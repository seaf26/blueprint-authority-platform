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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class DiscardIpcClaimDraft
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private IpcClaimDraftRepository $drafts) {}

    /**
     * @param  array{contract_id:string,work_item_id:string,expected_version:int,command_id:string}  $input
     * @return array<string, mixed>
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(/** @return array<string, mixed> */ function () use ($user, $account, $input): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->available($contract) || $contract->awardedCompanyId !== $current->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->access->allows(new ScopedAccessRequest($current->id, 'payments.ipc.submit', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::ROLES, phase: 'Execution', recordState: 'submitted'))) {
                return ['status' => 'denied'];
            }
            if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'source-changed'];
            }
            $draft = $this->drafts->draftForWorkItemForUpdate($current->id, $contract->id, $input['work_item_id']);
            if ($draft === null || $draft->project_id !== $contract->projectId || (int) $draft->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'source-changed'];
            }
            if (! is_string($draft->id)) {
                return ['status' => 'source-changed'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $current->id, 'contractId' => $contract->id, 'workItemId' => $input['work_item_id'], 'expectedVersion' => $input['expected_version'], 'action' => 'discard'], JSON_THROW_ON_ERROR));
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
                if (! is_array($result) || $version === null || ($result['state'] ?? null) !== 'discarded'
                    || ($result['draftId'] ?? null) !== $prior->draft_id || ($result['workItemId'] ?? null) !== $input['work_item_id']
                    || ($result['businessVersion'] ?? null) !== $input['expected_version'] + 1
                    || $version->project_id !== $contract->projectId || $version->contract_id !== $contract->id
                    || $version->contractor_company_id !== $current->company_id || $version->contractor_account_id !== $current->id
                    || $version->contract_work_item_id !== $input['work_item_id']
                    || (int) $version->contract_business_version !== $contract->businessVersion
                    || (int) $version->version_contract_business_version !== $contract->businessVersion
                    || (int) $version->business_version !== $input['expected_version'] + 1
                    || $version->version_state !== 'discarded' || $version->recorded_by_customer_account_id !== $current->id
                    || $versionLines !== [] || ($result['lines'] ?? null) !== []) {
                    return ['status' => 'retry-conflict'];
                }

                $replayedResult = [];
                foreach ($result as $key => $value) {
                    if (! is_string($key)) {
                        return ['status' => 'retry-conflict'];
                    }
                    $replayedResult[$key] = $value;
                }

                return ['status' => 'replayed', 'result' => $replayedResult];
            }
            if ((int) $draft->business_version !== $input['expected_version'] || $draft->state !== 'active') {
                return ['status' => 'version-conflict'];
            }
            $at = now();
            $version = (int) $draft->business_version + 1;
            $this->drafts->updateDraft($draft->id, ['business_version' => $version, 'state' => 'discarded', 'updated_at' => $at]);
            $this->drafts->createVersion(['id' => (string) Str::uuid(), 'draft_id' => $draft->id, 'business_version' => $version, 'contract_business_version' => $contract->businessVersion, 'state' => 'discarded', 'lines' => json_encode([], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => $current->id, 'recorded_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
            $result = ['draftId' => $draft->id, 'workItemId' => $input['work_item_id'], 'businessVersion' => $version, 'state' => 'discarded', 'lines' => [], 'recordedAt' => $at->toISOString()];
            $this->drafts->createCommand(['command_id' => $input['command_id'], 'draft_id' => $draft->id, 'actor_customer_account_id' => $current->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->drafts->appendAudit(['id' => (string) Str::uuid(), 'action' => 'payments.ipc.draft.discard', 'draft_id' => $draft->id, 'actor_customer_account_id' => $current->id, 'company_id' => $current->company_id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'business_version' => $version, 'metadata' => json_encode(['state' => 'discarded'], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);

            return ['status' => 'discarded', 'result' => $result];
        }, 3);
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
