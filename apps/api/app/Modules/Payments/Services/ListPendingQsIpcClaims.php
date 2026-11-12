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
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Support\Str;

final readonly class ListPendingQsIpcClaims
{
    /** @var list<string> */
    private const ROLES = ['execution-quantity-surveyor'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->contractIsAvailable($contract)) {
            return ['status' => 'source-changed'];
        }
        if (! $this->authorized($account->id, $contract)) {
            return ['status' => 'denied'];
        }

        $workItems = [];
        foreach ($this->contracts->workItemsForSite($contract->id, $contract->businessVersion) as $workItem) {
            if ($workItem->contractId === $contract->id && $workItem->projectId === $contract->projectId
                && $workItem->contractBusinessVersion === $contract->businessVersion
                && $workItem->sourceFileVersionId === $contract->termsFileVersionId) {
                $workItems[$workItem->id] = $workItem;
            }
        }

        $items = array_map(fn (object $claim): array => [
            'claimId' => $claim->claim_id,
            'businessVersion' => (int) $claim->business_version,
            'concurrencyVersion' => (int) $claim->concurrency_version,
            'submittedAt' => $claim->submitted_at,
            'submittedQuantity' => $claim->submitted_quantity,
            'revisionContext' => $claim->revision_of_claim_id === null ? null : [
                'previousClaimId' => $claim->revision_of_claim_id,
                'previousBusinessVersion' => (int) $claim->revision_parent_business_version,
                'returnComments' => $claim->revision_return_comments,
                'returnedAt' => $claim->revision_returned_at,
            ],
            'lines' => array_map(function (object $line) use ($workItems): array {
                $workItem = $workItems[$line->work_item_id] ?? null;
                $unitMatches = $workItem !== null && $workItem->unit === $line->unit;

                return [
                    'claimLineId' => $line->claim_line_id,
                    'evidenceFileVersionIds' => $this->fileVersionIds($line->evidence_refs ?? null),
                    'workItemId' => $line->work_item_id,
                    'acceptedQuantityRef' => [
                        'recordType' => 'accepted-quantity',
                        'recordId' => $line->accepted_quantity_id,
                        'businessVersion' => $line->accepted_quantity_business_version,
                    ],
                    'acceptedQuantity' => $line->accepted_quantity,
                    'unit' => $line->unit,
                    'submittedQuantity' => $line->submitted_quantity,
                    'maximumSupportedQuantity' => $line->maximum_supported_quantity,
                    'previouslyQsCertifiedQuantity' => $line->previously_qs_certified_quantity,
                    'contractBaseline' => $workItem === null ? null : [
                        'itemCode' => $workItem->itemCode,
                        'description' => $workItem->description,
                        'discipline' => $workItem->discipline,
                        'contractedQuantity' => $unitMatches ? $workItem->contractedQuantity : null,
                        'unit' => $unitMatches ? $workItem->unit : null,
                        'termsFileVersionId' => $workItem->sourceFileVersionId,
                    ],
                    'conditions' => $line->conditions,
                ];
            }, $claim->lines),
        ], $this->claims->pendingQsClaimsForContract($contract->id, $contract->projectId, $contract->businessVersion, $account->id));

        return ['status' => 'ok', 'items' => $items];
    }

    /** @return list<string> */
    private function fileVersionIds(mixed $raw): array
    {
        if (! is_string($raw)) {
            return [];
        }
        try {
            $refs = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return [];
        }
        if (! is_array($refs) || ! array_is_list($refs)) {
            return [];
        }
        $ids = [];
        foreach ($refs as $ref) {
            $id = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            if (is_string($id) && Str::isUuid($id)) {
                $ids[] = $id;
            }
        }

        return array_values(array_unique($ids));
    }

    private function contractIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payments.ipc.qs-certify',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'submitted',
        ));
    }
}
