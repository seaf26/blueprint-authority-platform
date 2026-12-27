<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** The guarantee letter of an advance and the bank proof of a contract payment (spec 363, section 6). */
final readonly class ContractPaymentFiles
{
    public const PURPOSES = ['guarantee' => ContractPayments::GUARANTEE_KIND, 'transfer' => ContractPayments::TRANSFER_KIND];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $files,
        private PrivateEvidenceObjectStore $objects,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,file_version_id?:string} */
    public function upload(User $user, string $contractId, string $purpose, string $commandId, UploadedFile $file): array
    {
        $resolve = fn (): ?array => $this->uploader($user, $contractId, $purpose);
        $source = $resolve();
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $outcome = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'], owningRecordType: ContractPayments::RECORD_TYPE, owningRecordId: $contractId,
            businessVersion: $source['businessVersion'], stillAuthorized: fn (bool $replay): bool => $resolve() === $source,
            scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: self::PURPOSES[$purpose],
            commandContext: ['contractId' => $contractId, 'purpose' => $purpose],
        ));

        return match ($outcome->status) {
            'created', 'replayed' => ['status' => $outcome->status === 'created' ? 'uploaded' : 'replayed', 'file_version_id' => (string) $outcome->record['file_version_id']],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'inaccessible'],
        };
    }

    /**
     * Only a file that a saved payment points at can be downloaded, by the people who see the money. A bank proof stays with
     * the Owner and the Contractor.
     *
     * @return array{status:string,stream?:resource,filename?:string,media_type?:string}
     */
    public function download(User $user, string $contractId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! CertificateMoneyAccess::seesAmounts($this->access, $account->id, $account->company_id, $contract)) {
            return ['status' => 'inaccessible'];
        }
        $kind = $this->pinnedKind($contract, $fileVersionId);
        if ($kind === null || ($kind === ContractPayments::TRANSFER_KIND && ! in_array($account->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true))) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->files->findOriginalVersionForContractScope($fileVersionId, $contract->projectId, $contract->id);
        if ($metadata === null || $metadata->evidenceKind !== $kind || $metadata->uploaderCompanyId !== $contract->ownerCompanyId
            || ($metadata->evidenceRef['owningBusinessVersion']['recordType'] ?? null) !== ContractPayments::RECORD_TYPE
            || ! in_array($metadata->mediaType, ['application/pdf', 'image/jpeg', 'image/png'], true)) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open((string) $metadata->evidenceRef['objectVersionId'], (string) $metadata->evidenceRef['checksumSha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $at = now();
        DB::table('payment_contract_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'payments.contract.file.download', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id,
            'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $fileVersionId,
            'metadata' => json_encode(['evidenceKind' => $kind], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
        ]);

        return ['status' => 'ready', 'stream' => $stream, 'filename' => $metadata->filename, 'media_type' => $metadata->mediaType];
    }

    private function pinnedKind(SiteContractSnapshot $contract, string $fileVersionId): ?string
    {
        if (DB::table('payment_contract_payables')->where('contract_id', $contract->id)->where('guarantee_file_version_id', $fileVersionId)->exists()) {
            return ContractPayments::GUARANTEE_KIND;
        }
        $isTransferProof = DB::table('payment_contract_transfers as transfer')->join('payment_contract_payables as payable', 'payable.id', '=', 'transfer.payable_id')
            ->where('payable.contract_id', $contract->id)->whereJsonContains('transfer.evidence_file_version_ids', $fileVersionId)->exists();

        return $isTransferProof ? ContractPayments::TRANSFER_KIND : null;
    }

    /** @return array{actorId:string,companyId:string,projectId:string,businessVersion:int}|null */
    private function uploader(User $user, string $contractId, string $purpose): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null) {
            return null;
        }
        $may = $purpose === 'guarantee'
            ? ContractPaymentAuthority::mayApprove($this->access, $account, $contract)
            : ContractPaymentAuthority::mayRecordTransfer($this->access, $account, $contract);

        return $may ? ['actorId' => (string) $account->id, 'companyId' => (string) $account->company_id, 'projectId' => $contract->projectId, 'businessVersion' => $contract->businessVersion] : null;
    }
}
