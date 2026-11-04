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
use App\Modules\Site\DTOs\SiteContractorDrawingSnapshot;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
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

        return DB::transaction(function () use ($account, $input): array {
            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->drawings->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                return $this->replay($prior, $fingerprint, $account->id);
            }
            $drawing = $this->drawings->drawingForUpdate($input['drawing_id']);
            if ($drawing === null) {
                return ['status' => 'inaccessible'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($drawing->contractId);
            if ($contract === null || ! $this->sourceIsCurrent($drawing, $contract, $input['business_version'])) {
                return ['status' => 'source-changed'];
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null || ! $this->authorized($account->id, $contract, $drawing->discipline)) {
                return ['status' => 'denied'];
            }
            $design = $this->currentApprovedDesign($drawing, $contract);
            if ($design === null || ! $this->evidenceStillExact($drawing, $contract)) {
                return ['status' => 'source-changed'];
            }
            if ($account->id === $design->designSignerCustomerAccountId || $account->id === $design->ceoDecisionCustomerAccountId) {
                return ['status' => 'denied'];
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
            foreach ($this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $contract->awardedCompanyId, $contract->projectId, $contract->id, 'site.drawing.submit', ['contractor-site-engineer'], $at,
            ) as $recipientId) {
                $this->notifications->record(
                    $eventId, $recipientId, $contract->projectId, $contract->id, $category, $drawing->title,
                    '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-contractor-drawing-form',
                    'site.drawing.submit', false, $drawing->discipline, $at,
                );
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

        return $design !== null && $design->discipline === $drawing->discipline ? $design : null;
    }

    private function evidenceStillExact(SiteContractorDrawingSnapshot $drawing, SiteContractSnapshot $contract): bool
    {
        $version = $this->fileVersions->findOriginalVersionForOwner(
            $drawing->fileVersionId,
            $contract->projectId,
            $contract->awardedCompanyId,
            'shop-drawing',
            $drawing->id,
            $drawing->businessVersion,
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

    /** @return array{status:string,result?:array<string,mixed>} */
    private function replay(object $prior, string $fingerprint, string $accountId): array
    {
        if ($prior->actor_customer_account_id !== $accountId || $prior->command_type !== 'site.drawing.review'
            || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }
        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($result)) {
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
