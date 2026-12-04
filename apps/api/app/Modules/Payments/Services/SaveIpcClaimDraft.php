<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimDraftRepository;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class SaveIpcClaimDraft
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteAcceptedQuantityForPaymentReader $siteQuantities,
        private IpcClaimRepository $claims,
        private IpcClaimDraftRepository $drafts,
    ) {}

    /**
     * @param  array{contract_id:string,work_item_id:string,expected_version:int,command_id:string,lines:list<array{accepted_quantity_id:string,accepted_quantity_business_version:int,claimed_quantity:string}>}  $input
     * @return array<string, mixed>
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->available($contract) || $contract->awardedCompanyId !== $current->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->access->allows(new ScopedAccessRequest(
                $current->id,
                'payments.ipc.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                recordState: 'submitted',
            ))) {
                return ['status' => 'denied'];
            }
            if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'source-changed'];
            }

            $workItem = $this->contracts->workItemForSiteForUpdate($contract->id, $input['work_item_id'], $contract->businessVersion);
            if ($workItem === null || $workItem->projectId !== $contract->projectId
                || $workItem->contractBusinessVersion !== $contract->businessVersion
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId) {
                return ['status' => 'source-changed'];
            }

            $normalizedLines = array_map(static fn (array $line): array => [
                'acceptedQuantityId' => $line['accepted_quantity_id'],
                'acceptedQuantityBusinessVersion' => $line['accepted_quantity_business_version'],
                'claimedQuantity' => $line['claimed_quantity'],
            ], $input['lines']);
            usort($normalizedLines, static fn (array $a, array $b): int => strcmp($a['acceptedQuantityId'], $b['acceptedQuantityId']));
            $fingerprint = hash('sha256', json_encode([
                'actorId' => $current->id,
                'contractId' => $contract->id,
                'workItemId' => $workItem->id,
                'expectedVersion' => $input['expected_version'],
                'lines' => $normalizedLines,
            ], JSON_THROW_ON_ERROR));
            $prior = $this->drafts->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $current->id || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                try {
                    $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
                    $version = is_array($result) && is_int($result['businessVersion'] ?? null)
                        ? $this->drafts->draftVersionForUpdate($prior->draft_id, $result['businessVersion'])
                        : null;
                    $versionLines = $version === null ? null : json_decode($version->lines, true, 512, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    return ['status' => 'retry-conflict'];
                }
                // A save that started a new round after a submitted draft was sent as version 0 but continued its numbering.
                $savedVersion = is_array($result) && is_int($result['businessVersion'] ?? null) ? $result['businessVersion'] : null;
                $replayBase = $input['expected_version'];
                if ($replayBase === 0 && $savedVersion !== null && $savedVersion > 1
                    && $this->drafts->draftVersionForUpdate($prior->draft_id, $savedVersion - 1)?->version_state === 'submitted') {
                    $replayBase = $savedVersion - 1;
                }
                if (! is_array($result) || $version === null || ($result['state'] ?? null) !== 'active'
                    || ($result['draftId'] ?? null) !== $prior->draft_id || ($result['workItemId'] ?? null) !== $workItem->id
                    || ($result['businessVersion'] ?? null) !== $replayBase + 1
                    || $version->project_id !== $contract->projectId || $version->contract_id !== $contract->id
                    || $version->contractor_company_id !== $current->company_id || $version->contractor_account_id !== $current->id
                    || $version->contract_work_item_id !== $workItem->id
                    || (int) $version->contract_business_version !== $contract->businessVersion
                    || (int) $version->version_contract_business_version !== $contract->businessVersion
                    || (int) $version->business_version !== $replayBase + 1
                    || $version->version_state !== 'active' || $version->recorded_by_customer_account_id !== $current->id
                    || ! is_array($versionLines) || $versionLines !== ($result['lines'] ?? null)
                    || ! Json::sameValue($versionLines, $normalizedLines)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }

            $acceptedSources = [];
            foreach ($input['lines'] as $line) {
                $source = $this->siteQuantities->findAcceptedQuantity($contract->id, $line['accepted_quantity_id'], $line['accepted_quantity_business_version'], forUpdate: true);
                if ($source === null || $source->contractId !== $contract->id || $source->projectId !== $contract->projectId
                    || $source->contractBusinessVersion !== $contract->businessVersion) {
                    return ['status' => 'source-changed'];
                }
                if (! in_array($source->grade, ['A', 'B'], true)) {
                    return ['status' => 'grade-not-claimable'];
                }
                if ($source->contractWorkItemId !== $workItem->id || $source->unit !== $workItem->unit) {
                    return ['status' => 'work-item-mismatch'];
                }
                $sourceKey = $source->id.':'.$source->businessVersion;
                if (isset($acceptedSources[$sourceKey])) {
                    return ['status' => 'quantity-exceeded'];
                }
                $acceptedSources[$sourceKey] = true;
                if (($source->grade === 'A' && $source->condition !== null)
                    || ($source->grade === 'B' && ($source->condition === null
                        || ($source->condition['responsibleCompanyId'] ?? null) !== $contract->awardedCompanyId
                        || ($source->condition['status'] ?? null) !== 'open'))
                    || $source->evidenceRefs === []
                    || count(array_filter($source->evidenceRefs, static fn (array $ref): bool => isset($ref['fileVersionId']))) !== count($source->evidenceRefs)) {
                    return ['status' => 'source-changed'];
                }

                $alreadySubmitted = $this->claims->submittedQuantityForSource($source->id, $source->businessVersion);
                if (! $this->claims->quantityFits($source->acceptedQuantity, $alreadySubmitted, $line['claimed_quantity'])) {
                    return ['status' => 'quantity-exceeded'];
                }
            }

            $draft = $this->drafts->draftForWorkItemForUpdate($current->id, $contract->id, $workItem->id);
            // A submitted draft is not listed to the Contractor, so the next claim on this work item may also start from version 0.
            $acceptedVersions = $draft === null ? [0] : [(int) $draft->business_version];
            if ($draft !== null && $draft->state === 'submitted') {
                $acceptedVersions[] = 0;
            }
            if (! in_array($input['expected_version'], $acceptedVersions, true)) {
                return ['status' => 'version-conflict'];
            }

            $at = now();
            $draftId = $draft->id ?? (string) Str::uuid();
            $version = ($draft === null ? 0 : (int) $draft->business_version) + 1;
            $state = 'active';
            if ($draft === null) {
                $this->drafts->createDraft([
                    'id' => $draftId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                    'contract_business_version' => $contract->businessVersion, 'contractor_company_id' => $current->company_id,
                    'contractor_account_id' => $current->id, 'contract_work_item_id' => $workItem->id,
                    'business_version' => $version, 'state' => $state, 'submitted_claim_id' => null,
                    'created_at' => $at, 'updated_at' => $at,
                ]);
            } else {
                if ($draft->contractor_company_id !== $current->company_id || $draft->project_id !== $contract->projectId
                    || (int) $draft->contract_business_version !== $contract->businessVersion) {
                    return ['status' => 'source-changed'];
                }
                $this->drafts->updateDraft($draftId, ['business_version' => $version, 'state' => $state, 'submitted_claim_id' => null, 'updated_at' => $at]);
            }
            $this->drafts->createVersion([
                'id' => (string) Str::uuid(), 'draft_id' => $draftId, 'business_version' => $version,
                'contract_business_version' => $contract->businessVersion, 'state' => $state,
                'lines' => json_encode($normalizedLines, JSON_THROW_ON_ERROR),
                'recorded_by_customer_account_id' => $current->id, 'recorded_at' => $at,
                'created_at' => $at, 'updated_at' => $at,
            ]);
            $result = ['draftId' => $draftId, 'workItemId' => $workItem->id, 'businessVersion' => $version, 'state' => $state, 'lines' => $normalizedLines, 'recordedAt' => $at->toISOString()];
            $this->drafts->createCommand([
                'command_id' => $input['command_id'], 'draft_id' => $draftId, 'actor_customer_account_id' => $current->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->drafts->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'payments.ipc.draft.save', 'draft_id' => $draftId,
                'actor_customer_account_id' => $current->id, 'company_id' => $current->company_id,
                'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'business_version' => $version,
                'metadata' => json_encode(['lineCount' => count($normalizedLines), 'state' => $state], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);

            return ['status' => 'saved', 'result' => $result];
        }, 3);
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
