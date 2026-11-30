<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\CurrentCustomerAccountReader;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;

final readonly class ReadContractorIpcClaimHistory
{
    private const PAGE_SIZE = 50;

    public function __construct(
        private CurrentCustomerAccountReader $authority,
        private ScopedAccessAuthorizer $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimRepository $claims,
    ) {}

    /** @return array{status:string,items?:list<array<string,mixed>>,page?:int,pageSize?:int,hasNext?:bool,hasPrevious?:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        if ($page < 1 || $page > 1_000_000) {
            return ['status' => 'invalid'];
        }
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->awardedCompanyId !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $account->id,
            'contract.read',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            phase: 'Contracts',
            recordState: $contract->state,
        ))) {
            return ['status' => 'inaccessible'];
        }

        $rows = $this->claims->submittedClaimsForContractor(
            $contract->id,
            $contract->projectId,
            $account->company_id,
            ($page - 1) * self::PAGE_SIZE,
            self::PAGE_SIZE + 1,
        );
        $hasNext = count($rows) > self::PAGE_SIZE;
        $claims = array_slice($rows, 0, self::PAGE_SIZE);
        $claimIds = array_map(static fn (object $claim): string => (string) $claim->claim_id, $claims);
        $lineDecisionsByClaim = [];
        foreach ($this->claims->qsLineDecisionsForContractorHistory($contract->id, $contract->projectId, $account->company_id, $claimIds) as $line) {
            $lineDecisionsByClaim[$line->claim_id][] = [
                'claimLineId' => $line->claim_line_id,
                'unit' => $line->unit,
                'claimedQuantity' => (string) $line->claimed_quantity,
                'certifiedQuantity' => (string) $line->certified_quantity,
                'measuredQuantity' => $line->measured_quantity === null ? null : (string) $line->measured_quantity,
                'reductionReason' => $line->reduction_reason,
            ];
        }
        $items = array_map(static function (object $claim) use ($lineDecisionsByClaim): array {
            $qsDecision = $claim->qs_decision_id === null ? null : [
                'recordType' => 'ipc-qs-decision',
                'recordId' => $claim->qs_decision_id,
                'businessVersion' => (int) $claim->qs_decision_business_version,
                'certifiedQuantity' => (string) $claim->qs_certified_quantity,
                'decidedAt' => $claim->qs_decided_at,
                'lines' => $lineDecisionsByClaim[$claim->claim_id] ?? [],
            ];
            $reCertification = $claim->re_certification_id === null ? null : [
                'recordType' => 'ipc-re-certification',
                'recordId' => $claim->re_certification_id,
                'businessVersion' => (int) $claim->re_certification_business_version,
                'certifiedAt' => $claim->re_certified_at,
            ];
            $ownerInstruction = $claim->owner_instruction_id === null ? null : [
                'recordType' => 'ipc-owner-instruction',
                'recordId' => $claim->owner_instruction_id,
                'businessVersion' => (int) $claim->owner_instruction_business_version,
                'issuedAt' => $claim->owner_issued_at,
            ];
            $reReturn = $claim->re_return_id === null ? null : [
                'recordType' => 'ipc-re-return',
                'recordId' => $claim->re_return_id,
                'businessVersion' => (int) $claim->re_return_business_version,
                'comments' => $claim->re_return_comments,
                'returnedAt' => $claim->re_returned_at,
            ];
            $revisionOf = $claim->revision_of_claim_id === null ? null : [
                'recordType' => 'ipc-version',
                'recordId' => $claim->revision_of_claim_id,
                'businessVersion' => (int) $claim->previous_claim_business_version,
            ];
            $supersededBy = $claim->next_claim_id === null ? null : [
                'recordType' => 'ipc-version',
                'recordId' => $claim->next_claim_id,
                'businessVersion' => (int) $claim->next_claim_business_version,
            ];
            $stage = $reReturn !== null ? 'returned-to-qs'
                : ($ownerInstruction !== null ? 'owner-instructed'
                : ($reCertification !== null ? 're-certified'
                    : ($qsDecision !== null ? 'qs-certified' : 'submitted')));

            return [
                'claimRef' => [
                    'recordType' => 'ipc-version',
                    'recordId' => $claim->claim_id,
                    'businessVersion' => (int) $claim->claim_business_version,
                ],
                'contractBusinessVersion' => (int) $claim->contract_business_version,
                'state' => $claim->state,
                'stage' => $stage,
                'submittedAt' => $claim->submitted_at,
                'submittedQuantity' => (string) $claim->submitted_quantity,
                'qsDecision' => $qsDecision,
                'reCertification' => $reCertification,
                'reReturn' => $reReturn,
                'revisionOf' => $revisionOf,
                'supersededBy' => $supersededBy,
                'ownerInstruction' => $ownerInstruction,
            ];
        }, $claims);

        return ['status' => 'ready', 'items' => $items, 'page' => $page, 'pageSize' => self::PAGE_SIZE, 'hasNext' => $hasNext, 'hasPrevious' => $page > 1];
    }
}
