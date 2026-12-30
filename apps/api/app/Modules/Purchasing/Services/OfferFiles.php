<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * The supplier's own offer beside the typed prices (spec 364, part 4). Stored for the contractor company only and
 * deliberately without a contract scope: files with one can be reached by the other parties of the contract.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class OfferFiles
{
    public const MEDIA_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

    private const OWNER_TYPE = 'purchasing-offer';

    public function __construct(
        private PriceRequestStore $store,
        private PriceRequestBoard $board,
        private UploadScopedEvidenceFileVersion $uploads,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $files,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function attach(User $user, string $contractId, string $priceRequestId, string $askId, string $commandId, UploadedFile $file): array
    {
        $found = $this->find($user, $contractId, $priceRequestId, $askId);
        if ($found === null) {
            return ['status' => 'inaccessible'];
        }
        if ($found['row']->status !== 'asking') {
            return ['status' => 'denied'];
        }
        $member = $found['member'];
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file, commandId: $commandId, uploaderActorId: $member['accountId'], uploaderCompanyId: $member['companyId'], projectId: $member['contract']->projectId,
            owningRecordType: self::OWNER_TYPE, owningRecordId: $askId, businessVersion: 1,
            stillAuthorized: function (bool $isReplay) use ($user, $contractId, $priceRequestId, $askId): bool {
                $now = $this->find($user, $contractId, $priceRequestId, $askId, DB::transactionLevel() > 0);

                return $now !== null && ($isReplay || $now['row']->status === 'asking');
            },
            scopeCompanyId: $member['companyId'],
            evidenceKind: 'supplier-offer',
            onCreated: function (FileVersionMetadata $metadata) use ($member, $priceRequestId, $askId): void {
                $row = DB::table('purchasing_price_requests')->where('id', $priceRequestId)->first();
                $ask = $this->store->ask($row, $askId);
                DB::table('purchasing_price_asks')->where('id', $askId)->update(['file_version_id' => $metadata->id, 'file_name' => mb_substr($metadata->filename, 0, 255)]);
                $this->store->save($member, $row, [], 'file-attached', ['suppliers' => [(string) $ask?->supplier_name], 'fileVersionId' => $metadata->id]);
            },
            commandContext: ['priceRequestId' => $priceRequestId, 'askId' => $askId],
        ));

        return match ($upload->status) {
            'created', 'replayed' => ['status' => 'ready', 'result' => $this->board->present($member)],
            'retry-conflict' => ['status' => 'conflict'],
            default => ['status' => 'inaccessible'],
        };
    }

    /** @return array{name:string,mediaType:string,stream:resource}|null */
    public function open(User $user, string $contractId, string $priceRequestId, string $askId): ?array
    {
        $found = $this->find($user, $contractId, $priceRequestId, $askId);
        $fileId = $found['ask']->file_version_id ?? null;
        if ($found === null || $fileId === null || $this->versions->findOriginalVersionForOwner(
            (string) $fileId, $found['member']['contract']->projectId, $found['member']['companyId'], self::OWNER_TYPE, $askId, 1,
        ) === null) {
            return null;
        }
        $file = $this->files->findOriginal((string) $fileId, $found['member']['contract']->projectId);
        $stream = $file === null || ! in_array($file['media_type'], self::MEDIA_TYPES, true) ? false : $this->objects->open($file['object_version_id'], $file['checksum_sha256']);

        return is_resource($stream) ? ['name' => (string) $file['filename'], 'mediaType' => (string) $file['media_type'], 'stream' => $stream] : null;
    }

    /** @return array{member:Member,row:stdClass,ask:stdClass}|null */
    private function find(User $user, string $contractId, string $priceRequestId, string $askId, bool $forUpdate = false): ?array
    {
        $member = $this->store->member($user, $contractId, $forUpdate);
        $row = $member === null ? null : DB::table('purchasing_price_requests')->where('id', $priceRequestId)->where('contract_id', $member['contract']->id)
            ->where('company_id', $member['companyId'])->when($forUpdate, static fn ($query) => $query->lockForUpdate())->first();
        $ask = $row === null ? null : $this->store->ask($row, $askId);

        return $member === null || $row === null || $ask === null ? null : ['member' => $member, 'row' => $row, 'ask' => $ask];
    }
}
