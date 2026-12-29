<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Appends a scoped adjudication, escalation, final decision, or dependent release to one Grade C/D dispute. */
final readonly class RecordSiteGradeDisputeAction
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array<string,mixed> $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, string $disputeId, string $action, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $disputeId, $action, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $dispute = DB::table('site_grade_disputes')->where('id', $disputeId)->lockForUpdate()->first();
            if ($dispute === null) {
                return ['status' => 'inaccessible'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($dispute->contract_id);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $contract->projectId !== $dispute->project_id || $contract->businessVersion !== (int) $dispute->contract_business_version) {
                return ['status' => 'inaccessible'];
            }

            $inspection = DB::table('site_inspection_requests')->where('id', $dispute->inspection_request_id)->lockForUpdate()->first();
            if ($inspection === null || $inspection->project_id !== $contract->projectId || $inspection->contract_id !== $contract->id
                || (int) $inspection->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'inaccessible'];
            }
            $source = $this->source($input['sourceRef'] ?? null);
            $target = $this->source($input['target'] ?? null);
            if ($source === null || $target === null || $target['recordType'] !== 'grade-dispute' || $target['recordId'] !== $dispute->id
                || $target['businessVersion'] !== (int) $dispute->business_version || ! $this->sourceMatches($action, $source, $dispute, $inspection)) {
                return ['status' => 'source-changed'];
            }

            $permission = match ($action) {
                'review' => 'site.ir.dispute.review',
                'escalate' => 'site.ir.dispute.escalate',
                'decide' => 'site.ir.dispute.finalize',
                'release' => 'site.ir.dispute.release',
                default => null,
            };
            if ($permission === null || ! $this->authorized($actor->id, $actor->company_id, $contract, $inspection, $action, $permission)) {
                return ['status' => 'denied'];
            }

            $requestedEvidence = $input['evidence_file_version_ids'] ?? [];
            if ((in_array($action, ['review', 'decide'], true) && $requestedEvidence === []) || trim($input['reason']) === '') {
                return ['status' => 'source-changed'];
            }
            $evidence = $this->evidence($dispute, $requestedEvidence);
            if ($evidence === null) {
                return ['status' => 'source-changed'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'action' => $action, 'disputeId' => $disputeId, 'command' => $input], JSON_THROW_ON_ERROR));
            $priorCommand = DB::table('site_grade_dispute_actions')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($priorCommand !== null) {
                if ($priorCommand->actor_customer_account_id !== $actor->id || $priorCommand->actor_company_id !== $actor->company_id
                    || $priorCommand->grade_dispute_id !== $dispute->id
                    || $priorCommand->source_record_type !== $source['recordType'] || $priorCommand->source_record_id !== $source['recordId']
                    || (int) $priorCommand->source_business_version !== $source['businessVersion']
                    || ! hash_equals($priorCommand->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $result = json_decode($priorCommand->result, true, 512, JSON_THROW_ON_ERROR);
                $savedEvidence = json_decode($priorCommand->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                if (($result['result_id'] ?? null) !== $priorCommand->id || ($result['action'] ?? null) !== $action
                    || ! Json::sameValue($result['source_ref'] ?? null, $source) || ! Json::sameValue($savedEvidence, $evidence)) {
                    return ['status' => 'source-changed'];
                }
                $result['outcome'] = 'historical-result';

                return ['status' => 'replayed', 'result' => $result];
            }

            $latestReview = DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $disputeId)
                ->where('action_type', 'decision')->where('decision_level', 're')->orderByDesc('recorded_at')->first();
            $latestFinal = DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $disputeId)
                ->where('action_type', 'decision')->where('is_final', true)->first();
            $escalation = DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $disputeId)
                ->where('action_type', 'escalate')->first();
            $priorAction = null;
            $isFinal = false;
            if ($action === 'review') {
                if ($latestReview !== null || $latestFinal !== null || ! in_array($input['outcome'], ['upheld', 'overturned'], true)) {
                    return ['status' => 'unsupported'];
                }
                $isFinal = $input['outcome'] === 'overturned';
            } elseif ($action === 'escalate') {
                if ($latestReview === null || $latestReview->outcome !== 'upheld' || $escalation !== null || $latestFinal !== null
                    || $source['recordId'] !== $latestReview->id || $source['businessVersion'] !== (int) $latestReview->business_version) {
                    return ['status' => 'unsupported'];
                }
                $priorAction = $latestReview;
            } elseif ($action === 'decide') {
                if ($latestReview === null || $latestReview->outcome !== 'upheld' || $escalation === null || $latestFinal !== null
                    || $source['recordId'] !== $escalation->id || $source['businessVersion'] !== (int) $escalation->business_version
                    || ! in_array($input['outcome'], ['upheld', 'overturned'], true)) {
                    return ['status' => 'unsupported'];
                }
                $priorAction = $escalation;
                $isFinal = true;
            } elseif ($action === 'release') {
                $finalId = $source['recordId'];
                $finalDecision = DB::table('site_grade_dispute_actions')->where('id', $finalId)->where('grade_dispute_id', $disputeId)
                    ->where('action_type', 'decision')->where('is_final', true)->first();
                $dependent = DB::table('site_inspection_requests')->where('id', $input['dependent_record_id'])->lockForUpdate()->first();
                if ($finalDecision === null || (int) $finalDecision->business_version !== $source['businessVersion']
                    || $dependent === null || $dependent->predecessor_inspection_request_id !== $inspection->id
                    || $dependent->project_id !== $contract->projectId || $dependent->contract_id !== $contract->id
                    || (int) $dependent->business_version !== $input['dependent_business_version']
                    || (int) $dependent->contract_business_version !== $contract->businessVersion
                    || DB::table('site_grade_dispute_actions')->where('action_type', 'release')->where('dependent_inspection_request_id', $dependent->id)->exists()) {
                    return ['status' => 'source-changed'];
                }
                $priorAction = $finalDecision;
            }

            $now = now();
            $id = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $timelineSequence = ((int) DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $disputeId)->max('timeline_sequence')) + 1;
            $recordRef = ['recordType' => 'site-grade-dispute-action', 'recordId' => $id, 'businessVersion' => 1];
            $inspectionRef = ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version];
            $originalDecisionRef = ['recordType' => 'inspection-grade', 'recordId' => $dispute->original_decision_id, 'businessVersion' => (int) $dispute->original_decision_business_version];
            $result = ['result_id' => $id, 'event_id' => $eventId, 'outcome' => 'committed', 'action' => $action,
                'decision_outcome' => $input['outcome'] ?? null, 'record_ref' => $recordRef, 'inspection_ref' => $inspectionRef,
                'original_decision_ref' => $originalDecisionRef, 'source_ref' => $source,
                'prior_action_ref' => $priorAction === null ? null : $this->ref($priorAction->id, (int) $priorAction->business_version),
                'operative_decision_ref' => in_array($action, ['review', 'decide'], true) && ($input['outcome'] ?? null) === 'overturned' ? $recordRef : $originalDecisionRef];
            $values = ['id' => $id, 'grade_dispute_id' => $disputeId, 'action_type' => $action === 'review' || $action === 'decide' ? 'decision' : $action,
                'decision_level' => $action === 'review' ? 're' : ($action === 'decide' ? 'owner' : null), 'outcome' => $input['outcome'] ?? null,
                'is_final' => $isFinal, 'prior_action_id' => $priorAction?->id,
                'dependent_inspection_request_id' => $action === 'release' ? $input['dependent_record_id'] : null,
                'dependent_inspection_business_version' => $action === 'release' ? $input['dependent_business_version'] : null,
                'source_record_type' => $source['recordType'], 'source_record_id' => $source['recordId'], 'source_business_version' => $source['businessVersion'],
                'actor_customer_account_id' => $actor->id, 'actor_company_id' => $actor->company_id, 'reason' => trim($input['reason']),
                'evidence_refs' => json_encode($evidence, JSON_THROW_ON_ERROR), 'recorded_at' => $now, 'timeline_sequence' => $timelineSequence, 'business_version' => 1,
                'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $now, 'updated_at' => $now];
            DB::table('site_grade_dispute_actions')->insert($values);
            DB::table('site_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'site.ir.dispute.'.$action,
                'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $contract->projectId,
                'record_id' => $id, 'metadata' => json_encode(['gradeDisputeId' => $disputeId, 'inspectionRequestId' => $inspection->id,
                    'sourceRef' => $source, 'priorActionId' => $priorAction?->id], JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now]);
            $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $now->toISOString(), 'recordedAt' => $now->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => $this->role($action)],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ir.dispute.'.$action, 'result' => $recordRef,
                    'recordRef' => $inspectionRef, 'sourceRef' => $source, 'priorActionRef' => $result['prior_action_ref']]];
            DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.grade-dispute-action',
                'aggregate_id' => $id, 'scope_company_id' => $actor->company_id, 'scope_project_id' => $contract->projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now, 'updated_at' => $now]);

            if (in_array($action, ['review', 'decide'], true)) {
                $this->notifications->record('site-grade-dispute:'.$id, $dispute->submitted_by_customer_account_id, $contract->projectId,
                    $contract->id, 'returned', 'Grade dispute decision recorded', '/dashboard/site/inspections/'.$inspection->id.'?projectId='.$contract->projectId.'&contractId='.$contract->id,
                    'site.ir.dispute', occurredAt: $now, source: [
                        'record_type' => 'site.grade-dispute-action',
                        'record_id' => $id,
                        'business_version' => 1,
                    ], systemNoticeCode: 'grade-dispute-decision-recorded');
            }

            return ['status' => 'committed', 'result' => $result];
        }, 3);
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int}|null */
    private function source(mixed $source): ?array
    {
        if (! is_array($source) || ! is_string($source['recordType'] ?? null) || ! Str::isUuid($source['recordId'] ?? null)
            || ! is_int($source['businessVersion'] ?? null) || $source['businessVersion'] < 1) {
            return null;
        }

        return ['recordType' => $source['recordType'], 'recordId' => $source['recordId'], 'businessVersion' => $source['businessVersion']];
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $source */
    private function sourceMatches(string $action, array $source, object $dispute, object $inspection): bool
    {
        if ($action === 'review') {
            return $source['recordType'] === 'inspection-grade' && $source['recordId'] === $dispute->original_decision_id
                && $source['businessVersion'] === (int) $dispute->original_decision_business_version;
        }
        if ($action === 'escalate' || $action === 'decide') {
            return $source['recordType'] === 'site-grade-dispute-action';
        }

        return $action === 'release' && $source['recordType'] === 'site-grade-dispute-action';
    }

    private function authorized(string $actorId, string $companyId, object $contract, object $inspection, string $action, string $permission): bool
    {
        $roles = match ($action) {
            'review' => ['execution-resident-engineer'], 'escalate' => ['contractor-site-manager'], 'decide', 'release' => ['owner-ceo'], default => [],
        };
        $expectedCompany = match ($action) {
            'review' => $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null,
            'escalate' => $companyId === $contract->awardedCompanyId,
            'decide', 'release' => $companyId === $contract->ownerCompanyId,
            default => false,
        };

        return (bool) $expectedCompany && $this->access->allows(new ScopedAccessRequest($actorId, $permission,
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            $action === 'review' ? AppointmentRequirement::Execution : AppointmentRequirement::None,
            now(), $roles, phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state));
    }

    /** @return list<array<string,mixed>>|null */
    private function evidence(object $dispute, mixed $ids): ?array
    {
        if (! is_array($ids) || ! array_is_list($ids) || count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $available = json_decode($dispute->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($available)) {
            return null;
        }
        $result = [];
        foreach ($ids as $id) {
            if (! is_string($id)) {
                return null;
            }
            $matched = false;
            foreach ($available as $pin) {
                if (is_array($pin) && ($pin['fileVersionId'] ?? null) === $id) {
                    $result[] = $pin;
                    $matched = true;
                    break;
                }
            }
            if (! $matched) {
                return null;
            }
        }

        return $result;
    }

    private function role(string $action): string
    {
        return match ($action) {
            'review' => 'execution-resident-engineer', 'escalate' => 'contractor-site-manager', default => 'owner-ceo'
        };
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $id, int $version): array
    {
        return ['recordType' => 'site-grade-dispute-action', 'recordId' => $id, 'businessVersion' => $version];
    }
}
