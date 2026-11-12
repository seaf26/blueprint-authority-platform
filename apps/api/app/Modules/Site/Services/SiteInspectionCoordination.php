<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Events\SiteCommittedEventEnvelope;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Cross-Contract overlap coordination. The project-scoped RE permission is required for every operation. */
final readonly class SiteInspectionCoordination
{
    /** @var list<string> */
    private const ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private SiteInspectionOverlapMatcher $overlapMatcher,
    ) {}

    /** @return array{status:string,overlaps?:list<array<string,mixed>>,decisions?:list<array<string,mixed>>} */
    public function list(User $user, string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->authorized($actor->id, $projectId)) {
            return ['status' => 'inaccessible'];
        }
        $currentActor = $this->authority->customerAccountFor($user);
        if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
            || ! $this->authorized($currentActor->id, $projectId)) {
            return ['status' => 'inaccessible'];
        }

        $overlaps = $this->overlapsForProject($projectId, $actor->company_id);
        $decisions = [];
        foreach ($this->inspections->coordinationDecisionsForProject($projectId) as $row) {
            $refs = json_decode((string) $row->inspection_refs, true);
            $instructions = json_decode((string) $row->contractor_instructions, true);
            if (! is_array($refs) || count($refs) !== 2 || ! is_array($instructions)) {
                return ['status' => 'unavailable'];
            }
            $contractIds = array_values(array_unique(array_filter(array_map(
                static fn (mixed $item): mixed => is_array($item) ? ($item['contractId'] ?? null) : null,
                $refs,
            ), 'is_string')));
            if (count($contractIds) !== 2 || collect($contractIds)->contains(fn (string $contractId): bool =>
                $this->contracts->activeExecutionAppointmentId($actor->company_id, $projectId, $contractId, now()) === null)) {
                continue;
            }
            $decisions[] = [
                'ref' => ['recordType' => 'site-ir-coordination', 'recordId' => $row->id, 'businessVersion' => (int) $row->business_version],
                'decisionType' => $row->decision_type,
                'reason' => $row->reason,
                'inspectionRefs' => $refs,
                'contractorInstructions' => $instructions,
                'coordinatorAccountId' => $row->coordinator_customer_account_id,
                'recordedAt' => Carbon::parse($row->recorded_at)->toISOString(),
            ];
        }

        return ['status' => 'ready', 'overlaps' => $overlaps, 'decisions' => $decisions];
    }

    /**
     * @param array{command_id:string,decision_type:string,reason:string,inspection_refs:list<array{recordId:string,businessVersion:int}>,contractor_instructions:array<string,string>} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function record(User $user, string $projectId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->authorized($actor->id, $projectId)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $projectId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! $this->authorized($currentActor->id, $projectId)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $fingerprint = hash('sha256', json_encode([
                'actorId' => $actor->id,
                'projectId' => $projectId,
                'command' => $input,
            ], JSON_THROW_ON_ERROR));

            // Rebuild the current source pair before returning even an identical
            // receipt. Coordination history must not outlive its source scope.
            $overlaps = $this->overlapsForProject($projectId, $actor->company_id);
            $matchingPair = SiteInspectionCoordinationReplay::matchingPair($input['inspection_refs'], $overlaps);
            if ($matchingPair === null) {
                return ['status' => 'source-changed'];
            }
            $companyIds = array_values(array_unique(array_column($matchingPair, 'contractorCompanyId')));
            sort($companyIds);
            $instructionCompanies = array_keys($input['contractor_instructions']);
            sort($instructionCompanies);
            if (count($companyIds) !== 2 || $companyIds !== $instructionCompanies) {
                return ['status' => 'invalid'];
            }
            $storedRefs = SiteInspectionCoordinationReplay::orderedPair($input['inspection_refs'], $matchingPair);

            $prior = $this->inspections->coordinationDecisionForCommand($input['command_id']);
            if ($prior !== null) {
                if (! SiteInspectionCoordinationReplay::matchesDecision(
                    $prior, $projectId, $actor->id, $actor->company_id, $input, $storedRefs, $fingerprint,
                )) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->decisionResult($prior)];
            }
            $at = now();
            $decisionId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $decisionRef = ['recordType' => 'site-ir-coordination', 'recordId' => $decisionId, 'businessVersion' => 1];
            $this->inspections->createCoordinationDecision([
                'id' => $decisionId,
                'project_id' => $projectId,
                'decision_type' => $input['decision_type'],
                'reason' => trim($input['reason']),
                'inspection_refs' => json_encode($storedRefs, JSON_THROW_ON_ERROR),
                'contractor_instructions' => json_encode($input['contractor_instructions'], JSON_THROW_ON_ERROR),
                'coordinator_customer_account_id' => $actor->id,
                'coordinator_company_id' => $actor->company_id,
                'command_id' => $input['command_id'],
                'command_fingerprint' => $fingerprint,
                'business_version' => 1,
                'recorded_at' => $at,
                'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => 'site.ir.coordinate',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $projectId,
                'record_id' => $decisionId,
                'metadata' => json_encode([
                    'decisionType' => $input['decision_type'],
                    'inspectionRefs' => array_map(static fn (array $item): array => $item['inspectionRef'], $storedRefs),
                    'instructionCompanies' => $companyIds,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $first = $storedRefs[0];
            $sourceRef = $first['inspectionRef'];
            $event = SiteCommittedEventEnvelope::from([
                'eventId' => $eventId,
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'source' => $sourceRef,
                'scope' => ['projectId' => $projectId, 'contractId' => $first['contractId']],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => self::ROLES[0]],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $input['command_id'],
                'payload' => [
                    'kind' => 'workflow-transition',
                    'transition' => 'site.ir.coordinate',
                    'result' => $decisionRef,
                    'evidenceRefs' => [],
                    'decisionType' => $input['decision_type'],
                    'inspectionRefs' => array_map(static fn (array $item): array => $item['inspectionRef'], $storedRefs),
                ],
            ]);
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.ir-coordination',
                'aggregate_id' => $decisionId,
                'scope_company_id' => $actor->company_id,
                'scope_project_id' => $projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            return ['status' => 'recorded', 'result' => [
                'ref' => $decisionRef,
                'decisionType' => $input['decision_type'],
                'recordedAt' => $at->toISOString(),
            ]];
        }, 3);
    }

    /** @return list<array<string,mixed>> */
    private function overlapsForProject(string $projectId, string $coordinatorCompanyId): array
    {
        $contracts = [];
        foreach ($this->contracts->activeSiteContractsForProject($projectId) as $contract) {
            if ($contract->projectId !== $projectId || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
                continue;
            }
            if ($this->contracts->activeExecutionAppointmentId($coordinatorCompanyId, $projectId, $contract->id, now()) === null) {
                continue;
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($handover !== null) {
                $contracts[$contract->id] = ['contract' => $contract, 'handover' => $handover];
            }
        }

        $items = [];
        foreach ($this->inspections->openForProject($projectId) as $row) {
            $scope = $contracts[$row->contract_id] ?? null;
            if ($scope === null || $row->project_id !== $projectId
                || (int) $row->contract_business_version !== $scope['contract']->businessVersion
                || $row->handover_id !== $scope['handover']->handoverId
                || $row->handover_revision_id !== $scope['handover']->revisionId
                || (int) $row->handover_business_version !== $scope['handover']->businessVersion
                || ! in_array($row->state, ['submitted', 'claimed'], true)
                || ! is_string($row->location_grid) || trim($row->location_grid) === ''
                || ! $this->validWindow($row->inspection_window_start_date ?? null, $row->inspection_window_end_date ?? null)) {
                continue;
            }
            $items[] = [
                'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $row->id, 'businessVersion' => (int) $row->business_version],
                'contractId' => $scope['contract']->id,
                'contractBusinessVersion' => $scope['contract']->businessVersion,
                'contractorCompanyId' => $scope['contract']->awardedCompanyId,
                'state' => $row->state,
                'locationGrid' => $row->location_grid,
                'inspectionWindow' => ['startDate' => (string) $row->inspection_window_start_date, 'endDate' => (string) $row->inspection_window_end_date],
                'submittedAt' => Carbon::parse($row->submitted_at)->toISOString(),
            ];
        }

        return $this->overlapMatcher->find($items);
    }

    private function validWindow(mixed $start, mixed $end): bool
    {
        $date = static function (mixed $value): bool {
            if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
                return false;
            }
            try {
                return Carbon::createFromFormat('!Y-m-d', $value)->format('Y-m-d') === $value;
            } catch (\Throwable) {
                return false;
            }
        };

        return $date($start) && $date($end) && $start <= $end;
    }

    private function authorized(string $accountId, string $projectId): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.ir.coordinate',
            ScopedGrantScope::project($projectId),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Execution',
        ));
    }

    /** @return array<string,mixed> */
    private function decisionResult(object $row): array
    {
        return [
            'ref' => ['recordType' => 'site-ir-coordination', 'recordId' => $row->id, 'businessVersion' => (int) $row->business_version],
            'decisionType' => $row->decision_type,
            'recordedAt' => Carbon::parse($row->recorded_at)->toISOString(),
        ];
    }
}
