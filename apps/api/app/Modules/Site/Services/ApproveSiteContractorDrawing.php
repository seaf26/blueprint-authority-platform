<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\DTOs\SiteContractorDrawingSnapshot;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Records one Consultant decision for a submitted Contractor drawing after live authority checks. */
final readonly class ApproveSiteContractorDrawing
{
    /** @var list<string> */
    private const REVIEW_ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteContractorDrawingRepository $drawings,
        private SiteContractorDrawingReviewQueueProjectionCache $reviewQueueProjections,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
    ) {}

    /**
     * @param  array{command_id:string,drawing_id:string,business_version:int,decision:string,reason:string}  $input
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

            $fingerprint = $this->fingerprint($account->id, $input);
            $drawing = $this->drawings->drawingForUpdate($input['drawing_id']);
            if ($drawing === null) {
                return ['status' => 'inaccessible'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($drawing->contractId);
            if ($contract === null) {
                return ['status' => 'source-changed'];
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null || ! $this->authorized($account->id, $contract, $drawing->discipline)) {
                return ['status' => 'denied'];
            }
            $design = $this->currentApprovedDesign($drawing, $contract);
            if ($design === null) {
                return ['status' => 'source-changed'];
            }
            if ($account->id === $design->designSignerCustomerAccountId || $account->id === $design->ceoDecisionCustomerAccountId) {
                return ['status' => 'denied'];
            }
            $prior = $this->drawings->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                return $this->replay($prior, $fingerprint, $account->id, $account->company_id, $drawing, $contract, $input);
            }
            if (! $this->sourceIsCurrent($drawing, $contract, $input['business_version'])
                || ! $this->evidenceStillExact($drawing, $contract)) {
                return ['status' => 'source-changed'];
            }

            if (! in_array($input['decision'], ['approved-for-field', 'rejected', 'revise-and-resubmit'], true)) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            if (! $this->drawings->recordReview($drawing, $input['decision'], $account->id, $input['reason'], $at)) {
                return ['status' => 'source-changed'];
            }
            $eventId = (string) Str::uuid();
            $reviewId = (string) Str::uuid();
            $recordRef = $this->recordRef($drawing->id, $drawing->businessVersion + 1);
            $reviewRef = ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1];
            $result = [
                'result_id' => $drawing->id,
                'event_id' => $eventId,
                'outcome' => 'committed',
                'warnings' => [],
                'record_ref' => $recordRef,
                'decision_ref' => $reviewRef,
            ];
            $this->drawings->createReview([
                'id' => $reviewId,
                'drawing_id' => $drawing->id,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'series_id' => $drawing->seriesId,
                'series_revision' => $drawing->seriesRevision,
                'submitted_business_version' => $drawing->businessVersion,
                'decision' => $input['decision'],
                'reason' => $input['reason'],
                'reviewer_customer_account_id' => $account->id,
                'consultant_company_id' => $account->company_id,
                'execution_appointment_id' => $appointmentId,
                'decided_at' => $at,
                'business_version' => 1,
                'created_at' => $at,
            ]);
            $this->drawings->createCommand([
                'command_id' => $input['command_id'],
                'drawing_id' => $drawing->id,
                'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id,
                'command_type' => 'site.drawing.review',
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $evidence = $this->decodeEvidence($drawing->evidenceRef);
            $this->drawings->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.drawing.review', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $drawing->id,
                'metadata' => json_encode([
                    'contractId' => $contract->id,
                    'reviewAppointmentId' => $appointmentId,
                    'decision' => $input['decision'],
                    'decisionId' => $reviewId,
                    'designRevisionId' => $drawing->designRevisionId,
                    'fileVersionId' => $drawing->fileVersionId,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $event = [
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'execution-site-engineer'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.drawing.review', 'result' => $recordRef, 'evidenceRefs' => [$evidence]],
            ];
            $this->drawings->appendOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
                'aggregate_type' => 'site.contractor-drawing', 'aggregate_id' => $drawing->id, 'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $category = $input['decision'] === 'approved-for-field' ? 'approved' : 'returned';
            $warningCode = null;
            $rejectionNumber = null;
            if (in_array($input['decision'], ['rejected', 'revise-and-resubmit'], true)) {
                $rejectionNumber = $this->drawings->negativeReviewCountForSeries($contract->id, $contract->businessVersion, $drawing->seriesId);
                $warningCode = match ($rejectionNumber) {
                    1 => 'shop-drawing-first-rejection-warning',
                    2 => 'shop-drawing-second-rejection-warning',
                    default => null,
                };
                if ($rejectionNumber >= 3) {
                    $this->appendPenaltyCandidateSourceEvent(
                        $contract->projectId,
                        $contract->id,
                        $account->company_id,
                        $drawing,
                        $reviewRef,
                        $recordRef,
                        $rejectionNumber,
                        $input['decision'],
                        $input['reason'],
                        $input['command_id'],
                        $at,
                    );
                }
            }
            $warningTitle = match ($warningCode) {
                'shop-drawing-first-rejection-warning' => 'First shop-drawing rejection warning',
                'shop-drawing-second-rejection-warning' => 'Second shop-drawing rejection warning',
                default => $drawing->title,
            };
            $targetPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id
                .($warningCode === null ? '#site-contractor-drawing-form' : '#site-contractor-drawing-history');
            foreach ($this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $contract->awardedCompanyId, $contract->projectId, $contract->id, 'site.drawing.submit', ['contractor-site-engineer'], $at,
            ) as $recipientId) {
                $this->notifications->record(
                    $warningCode === null ? $eventId : $reviewId,
                    $recipientId,
                    $contract->projectId,
                    $contract->id,
                    $category,
                    $warningTitle,
                    $targetPath,
                    'site.drawing.submit',
                    false,
                    $drawing->discipline,
                    $at,
                    $warningCode === null ? null : ['record_type' => 'site.contractor-drawing-review', 'record_id' => $reviewId, 'business_version' => 1],
                    $warningCode,
                );
            }
            if ($rejectionNumber === 3) {
                $escalationTitle = 'Third shop-drawing rejection requires review';
                $escalationPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'&section=review#site-drawing-review';
                $ownerEscalationPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'&section=review#site-drawing-escalations';
                foreach ($this->grants->activeCandidateCustomerAccountIdsForContractAction(
                    $account->company_id, $contract->projectId, $contract->id, 'site.drawing.review', ['execution-site-engineer'], $at,
                ) as $recipientId) {
                    $this->notifications->record(
                        $reviewId, $recipientId, $contract->projectId, $contract->id, 'assigned', $escalationTitle,
                        $escalationPath, 'site.drawing.review', true, $drawing->discipline, $at,
                        ['record_type' => 'site.contractor-drawing-review', 'record_id' => $reviewId, 'business_version' => 1],
                        'shop-drawing-third-rejection-escalation',
                    );
                }
                foreach ($this->grants->activeCandidateCustomerAccountIdsForContractAction(
                    $contract->ownerCompanyId, $contract->projectId, $contract->id, 'contract.read', ['owner-administrator', 'owner-ceo', 'owner-project-manager'], $at,
                ) as $recipientId) {
                    $this->notifications->record(
                        $reviewId, $recipientId, $contract->projectId, $contract->id, 'assigned', $escalationTitle,
                        $ownerEscalationPath, 'contract.read', false, $drawing->discipline, $at,
                        ['record_type' => 'site.contractor-drawing-review', 'record_id' => $reviewId, 'business_version' => 1],
                        'shop-drawing-third-rejection-escalation',
                    );
                }
            }
            DB::afterCommit(fn () => $this->reviewQueueProjections->invalidateContract($contract->id));

            return ['status' => $input['decision'] === 'approved-for-field' ? 'approved' : 'reviewed', 'result' => $result];
        }, 3);
    }

    private function sourceIsCurrent(SiteContractorDrawingSnapshot $drawing, SiteContractSnapshot $contract, int $businessVersion): bool
    {
        return $drawing->projectId === $contract->projectId
            && $drawing->contractBusinessVersion === $contract->businessVersion
            && $drawing->contractorCompanyId === $contract->awardedCompanyId
            && $drawing->status === 'submitted'
            && $drawing->businessVersion === $businessVersion
            && $contract->state === 'Active'
            && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $reviewRef
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $drawingRef
     */
    private function appendPenaltyCandidateSourceEvent(
        string $projectId,
        string $contractId,
        string $companyId,
        SiteContractorDrawingSnapshot $drawing,
        array $reviewRef,
        array $drawingRef,
        int $rejectionNumber,
        string $decision,
        string $reason,
        string $commandId,
        Carbon $at,
    ): void {
        $eventId = (string) Str::uuid();
        $occurredAt = $at->toISOString();
        $eventType = 'site.drawing.negative-review-candidate.recorded';
        $payload = [
            'eventId' => $eventId,
            'eventType' => $eventType,
            'schemaVersion' => 1,
            'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
            'source' => $reviewRef,
            'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
            'occurredAt' => $occurredAt,
            'recordedAt' => $occurredAt,
            'causationId' => $commandId,
            'payload' => [
                'kind' => 'shop-drawing-negative-review-candidate',
                'reviewRef' => $reviewRef,
                'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => $drawingRef['recordId'], 'businessVersion' => $drawing->businessVersion],
                'seriesId' => $drawing->seriesId,
                'seriesRevision' => $drawing->seriesRevision,
                'contractBusinessVersion' => $drawing->contractBusinessVersion,
                'rejectionNumber' => $rejectionNumber,
                'decision' => $decision,
                'reason' => $reason,
                'decidedAt' => $occurredAt,
            ],
        ];

        $this->drawings->appendOutboxMessage([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $eventType,
            'schema_version' => 1,
            'aggregate_type' => 'site.contractor-drawing-review',
            'aggregate_id' => $reviewRef['recordId'],
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'available_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.drawing.review',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::REVIEW_ROLES,
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'submitted',
        ));
    }

    private function currentApprovedDesign(SiteContractorDrawingSnapshot $drawing, SiteContractSnapshot $contract): ?ApprovedDesignRevisionSnapshot
    {
        $design = $this->designRevisions->findCurrentApproved(
            $contract->projectId,
            $drawing->designDrawingId,
            $drawing->designRevisionId,
            $drawing->designRevisionBusinessVersion,
            $drawing->designFileVersionId,
        );

        return $design !== null && SiteDisciplineMap::covers($design->discipline, $drawing->discipline) ? $design : null;
    }

    private function evidenceStillExact(SiteContractorDrawingSnapshot $drawing, SiteContractSnapshot $contract, ?int $ownerBusinessVersion = null): bool
    {
        $version = $this->fileVersions->findOriginalVersionForOwner(
            $drawing->fileVersionId,
            $contract->projectId,
            $contract->awardedCompanyId,
            'shop-drawing',
            $drawing->id,
            $ownerBusinessVersion ?? $drawing->businessVersion,
            $contract->id,
        );

        return $version !== null && hash_equals(
            hash('sha256', json_encode($this->sortKeys($this->decodeEvidence($drawing->evidenceRef)), JSON_THROW_ON_ERROR)),
            hash('sha256', json_encode($this->sortKeys($version->evidenceRef), JSON_THROW_ON_ERROR)),
        );
    }

    /** @return array<string,mixed> */
    private function decodeEvidence(mixed $value): array
    {
        $decoded = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($decoded) ? $decoded : [];
    }

    /** @param array<mixed> $value
     * @return array<mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$item) {
            if (is_array($item)) {
                $item = $this->sortKeys($item);
            }
        }
        unset($item);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $accountId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $accountId, 'commandType' => 'site.drawing.review', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @param array<string,mixed> $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function replay(
        object $prior,
        string $fingerprint,
        string $accountId,
        string $companyId,
        SiteContractorDrawingSnapshot $drawing,
        SiteContractSnapshot $contract,
        array $input,
    ): array {
        if ($prior->actor_customer_account_id !== $accountId || $prior->command_type !== 'site.drawing.review'
            || $prior->drawing_id !== $drawing->id || $prior->project_id !== $contract->projectId
            || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }
        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($result) || $drawing->contractId !== $contract->id || $drawing->projectId !== $contract->projectId
            || $drawing->contractBusinessVersion !== $contract->businessVersion || $drawing->contractorCompanyId !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $drawing->status !== $input['decision'] || $drawing->businessVersion !== $input['business_version'] + 1
            || ! $this->evidenceStillExact($drawing, $contract, $input['business_version'])) {
            return ['status' => 'retry-conflict'];
        }
        $reviewId = $result['decision_ref']['recordId'] ?? null;
        $review = is_string($reviewId) ? $this->drawings->reviewForUpdate($reviewId) : null;
        if ($review === null || $review->drawing_id !== $drawing->id || $review->project_id !== $contract->projectId
            || $review->contract_id !== $contract->id || (int) $review->contract_business_version !== $contract->businessVersion
            || $review->series_id !== $drawing->seriesId || (int) $review->series_revision !== $drawing->seriesRevision
            || (int) $review->submitted_business_version !== $input['business_version']
            || $review->decision !== $input['decision'] || $review->reason !== $input['reason']
            || $review->reviewer_customer_account_id !== $accountId || $review->consultant_company_id !== $companyId
            || (int) $review->business_version !== 1
            || ($result['result_id'] ?? null) !== $drawing->id
            || ($result['record_ref']['recordId'] ?? null) !== $drawing->id
            || (int) ($result['record_ref']['businessVersion'] ?? 0) !== $drawing->businessVersion
            || ($result['decision_ref']['recordType'] ?? null) !== 'site-contractor-drawing-review'
            || (int) ($result['decision_ref']['businessVersion'] ?? 0) !== 1) {
            return ['status' => 'retry-conflict'];
        }
        $result['outcome'] = 'historical-result';

        return ['status' => 'replayed', 'result' => $result];
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function recordRef(string $id, int $businessVersion): array
    {
        return ['recordType' => 'shop-drawing', 'recordId' => $id, 'businessVersion' => $businessVersion];
    }
}
