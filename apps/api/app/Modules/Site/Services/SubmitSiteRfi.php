<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Creates the immutable original Site RFI question; routing and answers are separate transitions. */
final readonly class SubmitSiteRfi
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteRfiRepository $rfis,
    ) {}

    /**
     * @param  array{command_id:string,rfi_id:string,contract_id:string,subject:string,question:string,drawing_refs:list<array{recordType:string,recordId:string,businessVersion:int}>,attachment_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->siteIsAvailable($contract) || $contract->awardedCompanyId !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->authorized($account->id, $contract, $input['drawing_refs'])) {
                return ['status' => 'denied'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $existing = $this->rfis->rfiForUpdate($input['rfi_id']);
            $prior = $this->rfis->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id
                    || $prior->rfi_id !== $input['rfi_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                if ($existing === null || $existing->project_id !== $contract->projectId
                    || $existing->contract_id !== $contract->id
                    || (int) $existing->contract_business_version !== $contract->businessVersion
                    || $existing->submitted_by_customer_account_id !== $account->id
                    || $existing->submitted_by_company_id !== $account->company_id
                    || (int) $existing->business_version !== 1) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->historicalResult($prior->result)];
            }
            if ($existing !== null
                || ! $this->drawingsAreExact($input['drawing_refs'], $contract)
                || ($attachments = $this->attachmentsAreExact($input['attachment_file_version_ids'], $contract, $account->id, $account->company_id, $input['rfi_id'])) === null) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $eventId = (string) Str::uuid();
            $result = $this->result($input['rfi_id'], $at);
            $this->rfis->createRfi([
                'id' => $input['rfi_id'], 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'subject' => $input['subject'], 'question' => $input['question'],
                'drawing_refs' => json_encode($input['drawing_refs'], JSON_THROW_ON_ERROR),
                'attachment_refs' => json_encode(array_map(static fn (FileVersionMetadata $file): array => $file->evidenceRef, $attachments), JSON_THROW_ON_ERROR),
                'state' => 'submitted', 'submitted_by_customer_account_id' => $account->id, 'submitted_by_company_id' => $account->company_id,
                'submitted_at' => $at, 'business_version' => 1, 'record_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $this->rfis->createCommand([
                'command_id' => $input['command_id'], 'rfi_id' => $input['rfi_id'], 'action' => 'submit',
                'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->rfis->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.rfi.submit', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['rfi_id'],
                'metadata' => json_encode(['contractId' => $contract->id, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
            ]);
            $this->rfis->appendOutboxMessage($this->outbox($eventId, $contract, $account->id, $account->company_id, $input['command_id'], $input['rfi_id'], $at));

            return ['status' => 'submitted', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param list<array{recordType:string,recordId:string,businessVersion:int}> $drawingRefs */
    private function authorized(string $accountId, SiteContractSnapshot $contract, array $drawingRefs): bool
    {
        foreach ($drawingRefs as $ref) {
            $drawing = $this->rfis->contractorDrawing($ref['recordId']);
            if ($drawing === null || ! $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'site.rfi.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::SUBMIT_ROLES,
                phase: 'Execution',
                discipline: $drawing->discipline,
                recordState: 'submitted',
            ))) {
                return false;
            }
        }

        return $drawingRefs !== [];
    }

    /** @param list<array{recordType:string,recordId:string,businessVersion:int}> $refs */
    private function drawingsAreExact(array $refs, SiteContractSnapshot $contract): bool
    {
        if ($refs === [] || count($refs) !== count(array_unique(array_map(static fn (array $ref): string => $ref['recordId'], $refs)))) {
            return false;
        }
        foreach ($refs as $ref) {
            $drawing = $this->rfis->contractorDrawing($ref['recordId']);
            if ($drawing === null || $ref['recordType'] !== 'shop-drawing' || $drawing->project_id !== $contract->projectId
                || $drawing->contract_id !== $contract->id || $drawing->status !== 'approved-for-field'
                || (int) $drawing->business_version !== $ref['businessVersion'] || (int) $drawing->contract_business_version !== $contract->businessVersion) {
                return false;
            }
            $design = $this->designRevisions->findCurrentApproved(
                $contract->projectId,
                $drawing->design_drawing_id,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->design_file_version_id,
            );
            $ownerVersion = $this->evidenceBusinessVersion($drawing->evidence_ref);
            $evidence = $ownerVersion === null ? null : $this->fileVersions->findOriginalVersionForOwner(
                $drawing->file_version_id,
                $contract->projectId,
                $contract->awardedCompanyId,
                'shop-drawing',
                $drawing->id,
                $ownerVersion,
                $contract->id,
            );
            if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $drawing->discipline) || $evidence === null
                || $evidence->uploaderCompanyId !== $contract->awardedCompanyId) {
                return false;
            }
        }

        return true;
    }

    private function evidenceBusinessVersion(string $evidenceRef): ?int
    {
        $decoded = json_decode($evidenceRef, true);
        $version = is_array($decoded) ? ($decoded['owningBusinessVersion']['businessVersion'] ?? null) : null;

        return is_int($version) && $version > 0 ? $version : null;
    }

    /** @param list<string> $ids
     * @return list<FileVersionMetadata>|null
     */
    private function attachmentsAreExact(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, string $rfiId): ?array
    {
        if (count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $attachments = [];
        foreach ($ids as $id) {
            $file = $this->fileVersions->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'site-rfi-question', $rfiId, 1, $contract->id);
            $scope = $file?->evidenceRef['scope'] ?? null;
            $owner = $file?->evidenceRef['owningBusinessVersion'] ?? null;
            if ($file === null || $file->uploaderActorId !== $accountId || ! is_array($scope) || ! is_array($owner)
                || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['companyId'] ?? null) !== $companyId || ($scope['contractId'] ?? null) !== $contract->id
                || ($owner['recordType'] ?? null) !== 'site-rfi-question' || ($owner['recordId'] ?? null) !== $rfiId || (int) ($owner['businessVersion'] ?? 0) !== 1) {
                return null;
            }
            $attachments[] = $file;
        }

        return $attachments;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.rfi.submit', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site RFI result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @return array<string,mixed> */
    private function result(string $rfiId, Carbon $at): array
    {
        return ['outcome' => 'committed', 'state' => 'submitted', 'record_ref' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'submittedAt' => $at->toISOString()];
    }

    /** @return array<string,mixed> */
    private function outbox(string $eventId, SiteContractSnapshot $contract, string $accountId, string $companyId, string $commandId, string $rfiId, Carbon $at): array
    {
        $ref = ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1];
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ref,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $accountId, 'organisationId' => $companyId, 'roleReference' => 'contractor-site-engineer'],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.rfi.submit', 'result' => $ref, 'evidenceRefs' => []]];

        return ['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'site.rfi', 'aggregate_id' => $rfiId, 'scope_company_id' => $companyId, 'scope_project_id' => $contract->projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at];
    }
}
