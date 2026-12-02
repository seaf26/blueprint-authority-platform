<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderEvaluationRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderEvaluationRepository implements TenderEvaluationRepository
{
    public function packageForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function configurationForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_evaluation_configurations')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : $this->readConfiguration((array) $row);
    }

    public function latestConfigurationForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')->lockForUpdate()->first();

        return $row === null ? null : $this->readConfiguration((array) $row);
    }

    /**
     * @param  array<string,mixed>  $configuration
     * @param  list<array<string,mixed>>  $criteria
     * @param  list<array<string,mixed>>  $committee
     * @param  list<array<string,mixed>>  $approvers
     * @return array<string,mixed>
     */
    public function appendConfiguration(array $configuration, array $criteria, array $committee, array $approvers): array
    {
        $now = now();
        $id = (string) Str::uuid();
        DB::table('tender_evaluation_configurations')->insert([
            'id' => $id, 'tender_package_id' => $configuration['tender_id'],
            'business_version' => $configuration['version'], 'package_business_version' => $configuration['package_version'],
            'amendment_allowed' => $configuration['amendment_allowed'],
            'alternative_minimum_assessments' => $configuration['alternative_minimum_assessments'],
            'alternative_decision_authority_account_id' => $configuration['alternative_decision_authority_account_id'],
            'technical_pass_mark_percentage' => $configuration['technical_pass_mark_percentage'] ?? null,
            'criteria_addendum_id' => $configuration['criteria_addendum_id'] ?? null,
            'command_id' => $configuration['command_id'], 'command_fingerprint' => $configuration['fingerprint'],
            'configured_by_customer_account_id' => $configuration['actor_id'], 'configured_by_role_reference' => $configuration['role_reference'],
            'created_at' => $now,
        ]);
        foreach ($criteria as $criterion) {
            DB::table('tender_evaluation_criteria')->insert([
                'id' => (string) Str::uuid(), 'configuration_id' => $id, 'criterion_key' => $criterion['criterion_id'],
                'category' => $criterion['category'], 'label' => $criterion['label'], 'label_ar' => $criterion['label_ar'] ?? null, 'weight' => $criterion['weight'],
                'minimum_score' => $criterion['minimum_score'], 'maximum_score' => $criterion['maximum_score'],
                'evidence_required' => $criterion['evidence_required'], 'created_at' => $now,
            ]);
        }
        $this->insertMembers('tender_evaluation_committee_members', $id, $committee, $now);
        $this->insertMembers('tender_evaluation_approval_members', $id, $approvers, $now);

        $action = $configuration['action'] ?? 'tender.evaluation.configure';
        $transition = $configuration['transition'] ?? $action;
        $audience = $configuration['audience_company_ids'] ?? [];
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => $action,
            'actor_customer_account_id' => $configuration['actor_id'], 'company_id' => $configuration['company_id'],
            'project_id' => $configuration['project_id'], 'tender_package_id' => $configuration['tender_id'],
            'metadata' => json_encode(['configurationId' => $id, 'businessVersion' => $configuration['version'], 'packageVersion' => $configuration['package_version'], 'amendmentAllowed' => $configuration['amendment_allowed'], 'criteriaAddendumId' => $configuration['criteria_addendum_id'] ?? null, 'audienceCompanyIds' => $audience, 'criterionIds' => array_column($criteria, 'criterion_id'), 'committeeAccountIds' => array_column($committee, 'customer_account_id'), 'approvalAccountIds' => array_column($approvers, 'customer_account_id'), 'alternativeMinimumAssessments' => $configuration['alternative_minimum_assessments'], 'alternativeDecisionAuthorityAccountId' => $configuration['alternative_decision_authority_account_id']], JSON_THROW_ON_ERROR),
            'occurred_at' => $now, 'created_at' => $now,
        ]);
        $eventId = $configuration['event_id'] ?? (string) Str::uuid();
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => ['recordType' => 'tender.evaluation-configuration', 'recordId' => $id, 'businessVersion' => $configuration['version']],
            'scope' => ['projectId' => $configuration['project_id'], 'companyId' => $configuration['company_id'], 'tenderId' => $configuration['tender_id']],
            'occurredAt' => $now->toISOString(), 'recordedAt' => $now->toISOString(),
            'attribution' => ['actorId' => $configuration['actor_id'], 'organisationId' => $configuration['company_id'], 'roleReference' => $configuration['role_reference']],
            'correlationId' => (string) Str::uuid(), 'causationId' => $configuration['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => ['recordType' => 'tender.evaluation-configuration', 'recordId' => $id, 'businessVersion' => $configuration['version'], 'packageVersion' => $configuration['package_version'], 'criteriaAddendumId' => $configuration['criteria_addendum_id'] ?? null, 'amendmentAllowed' => $configuration['amendment_allowed']], 'audienceCompanyIds' => $audience],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2,
            'aggregate_type' => 'tender.evaluation-configuration', 'aggregate_id' => $id,
            'scope_company_id' => $configuration['company_id'], 'scope_project_id' => $configuration['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return ['id' => $id, 'version' => $configuration['version'], 'package_version' => $configuration['package_version'], 'amendment_allowed' => (bool) $configuration['amendment_allowed'], 'criteria_addendum_id' => $configuration['criteria_addendum_id'] ?? null,
            'criteria' => $criteria, 'committee_account_ids' => array_column($committee, 'customer_account_id'), 'approval_account_ids' => array_column($approvers, 'customer_account_id'), 'alternative_minimum_assessments' => $configuration['alternative_minimum_assessments'], 'alternative_decision_authority_account_id' => $configuration['alternative_decision_authority_account_id'], 'technical_pass_mark_percentage' => $configuration['technical_pass_mark_percentage'] ?? null];
    }

    /** @param list<array<string,mixed>> $members */
    private function insertMembers(string $table, string $configurationId, array $members, mixed $now): void
    {
        foreach ($members as $member) {
            DB::table($table)->insert([
                'id' => (string) Str::uuid(), 'configuration_id' => $configurationId,
                'customer_account_id' => $member['customer_account_id'], 'role_reference' => $member['role_reference'], 'created_at' => $now,
            ]);
        }
    }

    /**
     * @param  array<string,mixed>  $row
     * @return array<string,mixed>
     */
    private function readConfiguration(array $row): array
    {
        $row['criteria'] = DB::table('tender_evaluation_criteria')->where('configuration_id', $row['id'])->orderBy('criterion_key')->get()
            ->map(static fn (object $item): array => ['criterion_id' => $item->criterion_key, 'category' => $item->category, 'label' => $item->label, 'label_ar' => $item->label_ar, 'weight' => (float) $item->weight, 'minimum_score' => (float) $item->minimum_score, 'maximum_score' => (float) $item->maximum_score, 'evidence_required' => (bool) $item->evidence_required])->all();
        $row['committee_account_ids'] = DB::table('tender_evaluation_committee_members')->where('configuration_id', $row['id'])->orderBy('customer_account_id')->pluck('customer_account_id')->all();
        $row['approval_account_ids'] = DB::table('tender_evaluation_approval_members')->where('configuration_id', $row['id'])->orderBy('customer_account_id')->pluck('customer_account_id')->all();
        $row['alternative_minimum_assessments'] = isset($row['alternative_minimum_assessments']) ? (int) $row['alternative_minimum_assessments'] : null;
        $row['alternative_decision_authority_account_id'] = $row['alternative_decision_authority_account_id'] ?? null;
        $row['technical_pass_mark_percentage'] = isset($row['technical_pass_mark_percentage']) ? (float) $row['technical_pass_mark_percentage'] : null;

        return $row;
    }
}
