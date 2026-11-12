<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Project-scoped Owner quality and Consultant response projection. */
final readonly class ReadProjectSiteQualityDashboard
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionDeadline $deadlines,
    ) {}

    /** @return array{status:string,report?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $fromDate, string $toDate): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        $role = $this->authority->roleForProjectAction(
            $user,
            'project.read',
            $projectId,
            AppointmentRequirement::None,
            self::OWNER_ROLES,
            'Execution',
        );
        if ($actor === null || $project === null || $project->ownerCompanyId !== $actor->company_id || $role === null) {
            return ['status' => 'inaccessible'];
        }

        $timezone = $project->timezone ?? 'UTC';
        $period = SiteQualityReportPeriod::parse($fromDate, $toDate, $timezone);
        if ($period === null) {
            return ['status' => 'invalid-period'];
        }
        $fromUtc = $period->fromUtc();
        $untilUtc = $period->untilUtc();
        $ruleAuthority = $this->authority->roleForProjectAction($user, 'project.settings.manage', $projectId, AppointmentRequirement::None, self::OWNER_ROLES);
        $rule = DB::table('site_quality_alert_rule_versions')->where('project_id', $projectId)->orderByDesc('business_version')->first();
        $ruleLabels = null;
        $ruleThreshold = null;
        if ($rule !== null) {
            try {
                $ruleLabels = $rule->critical_severity_labels === null
                    ? null
                    : json_decode($rule->critical_severity_labels, true, flags: JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                return ['status' => 'source-unavailable'];
            }
            if ($rule->critical_severity_labels !== null && $ruleLabels === null) {
                return ['status' => 'source-unavailable'];
            }
            $ruleThreshold = $rule->alert_above_count === null ? null : (int) $rule->alert_above_count;
            if ((int) $rule->business_version < 1 || (int) $rule->business_version > 4_294_967_295
                || (($ruleLabels === null) !== ($ruleThreshold === null))
                || ($ruleThreshold !== null && ($ruleThreshold < 0 || $ruleThreshold > 1_000_000))
                || ($ruleLabels !== null && ! self::isValidSeverityLabels($ruleLabels))
                || ! $this->hasValidAlertRuleProvenance($rule, $projectId, $actor->company_id, $ruleLabels, $ruleThreshold)) {
                return ['status' => 'source-unavailable'];
            }
        }
        $alertRule = [
            'businessVersion' => $rule === null ? 0 : (int) $rule->business_version,
            'criticalSeverityLabels' => $ruleLabels,
            'alertAboveCount' => $ruleThreshold,
            'canManage' => $ruleAuthority !== null,
        ];

        $activeContracts = [];
        $activeHandovers = [];
        foreach ($this->contracts->activeSiteContractsForProject($projectId) as $contract) {
            if ($contract->projectId !== $projectId || $contract->ownerCompanyId !== $actor->company_id
                || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
                continue;
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($handover === null || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'contract.read',
                ScopedGrantScope::contract($projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::OWNER_ROLES,
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
                continue;
            }
            $activeContracts[$contract->id] = $contract;
            $activeHandovers[$contract->id] = $handover;
        }

        $inspections = $activeContracts === [] ? collect() : DB::table('site_inspection_requests')
            ->where('project_id', $projectId)
            ->whereIn('contract_id', array_keys($activeContracts))
            ->where(function ($query) use ($activeContracts): void {
                foreach ($activeContracts as $contract) {
                    $query->orWhere(function ($scoped) use ($contract): void {
                        $scoped->where('contract_id', $contract->id)
                            ->where('contract_business_version', $contract->businessVersion);
                    });
                }
            })
            ->where('submitted_at', '>=', $fromUtc)
            ->where('submitted_at', '<', $untilUtc)
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get();

        $inspectionIds = $inspections->pluck('id')->all();
        $gradeAb = $inspectionIds === [] ? collect() : DB::table('site_inspection_grade_ab_decisions')->whereIn('inspection_request_id', $inspectionIds)->get()->keyBy('inspection_request_id');
        $gradeC = $inspectionIds === [] ? collect() : DB::table('site_inspection_grade_c_decisions')->whereIn('inspection_request_id', $inspectionIds)->get()->keyBy('inspection_request_id');
        $gradeD = $inspectionIds === [] ? collect() : DB::table('site_inspection_grade_d_decisions')->whereIn('inspection_request_id', $inspectionIds)->get()->keyBy('inspection_request_id');

        $counts = ['open' => 0, 'graded' => 0, 'gradeA' => 0, 'gradeB' => 0, 'gradeC' => 0, 'gradeD' => 0];
        $sla = ['configured' => 0, 'onTime' => 0, 'overdue' => 0, 'pending' => 0, 'unconfigured' => 0];
        $inspectionItems = [];
        foreach ($inspections as $inspection) {
            $contract = $activeContracts[$inspection->contract_id] ?? null;
            $handover = $activeHandovers[$inspection->contract_id] ?? null;
            if ($contract === null || $handover === null || $inspection->handover_id !== $handover->handoverId
                || $inspection->handover_revision_id !== $handover->revisionId
                || (int) $inspection->handover_business_version !== $handover->businessVersion) {
                continue;
            }
            $decision = $gradeAb->get($inspection->id) ?? $gradeC->get($inspection->id) ?? $gradeD->get($inspection->id);
            $grade = $gradeAb->has($inspection->id) ? $gradeAb->get($inspection->id)->grade
                : ($gradeC->has($inspection->id) ? 'C' : ($gradeD->has($inspection->id) ? 'D' : null));
            $isOpen = in_array($inspection->state, ['submitted', 'claimed'], true) && $decision === null;
            if ($isOpen) {
                $counts['open']++;
            }
            if ($grade !== null) {
                $counts['graded']++;
                $counts['grade'.strtoupper($grade)]++;
            }

            $clock = $this->deadlines->forInspection($inspection);
            $deadline = $clock['adjustedDueAt'];
            $slaOutcome = 'unconfigured';
            if ($deadline === null) {
                $sla['unconfigured']++;
            } else {
                $sla['configured']++;
                $respondedAt = $decision === null ? null : Carbon::parse($decision->inspected_at);
                if ($respondedAt !== null) {
                    $slaOutcome = $respondedAt->greaterThan($deadline) ? 'overdue' : 'on-time';
                } elseif (now()->greaterThan($deadline)) {
                    $slaOutcome = 'overdue';
                } else {
                    $slaOutcome = 'pending';
                }
                if ($slaOutcome === 'overdue') {
                    $sla['overdue']++;
                } elseif ($slaOutcome === 'on-time') {
                    $sla['onTime']++;
                } elseif ($slaOutcome === 'pending') {
                    $sla['pending']++;
                }
            }

            $inspectionItems[] = [
                'ref' => ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version],
                'contractId' => $contract->id,
                'contractorCompanyId' => $contract->awardedCompanyId,
                'state' => $isOpen ? 'open' : ($grade === null ? (string) $inspection->state : 'graded'),
                'grade' => $grade,
                'gradeDecisionRef' => $decision === null ? null : ['recordType' => 'inspection-grade', 'recordId' => $decision->id, 'businessVersion' => (int) $decision->business_version],
                'submittedAt' => Carbon::parse($inspection->submitted_at)->toISOString(),
                'deadlineAt' => $deadline?->toISOString(),
                'respondedAt' => $decision === null ? null : Carbon::parse($decision->inspected_at)->toISOString(),
                'slaOutcome' => $slaOutcome,
            ];
        }
        $alerts = ProjectSiteQualityAlerts::fromInspections($inspectionItems);

        $ncrRows = $activeContracts === [] ? collect() : DB::table('site_manual_ncrs')
            ->where('project_id', $projectId)
            ->where(function ($query) use ($activeContracts): void {
                foreach ($activeContracts as $contract) {
                    $query->orWhere(function ($scoped) use ($contract): void {
                        $scoped->where('contract_id', $contract->id)
                            ->where('contract_business_version', $contract->businessVersion);
                    });
                }
            })
            ->where('state', 'open')
            ->where('issued_at', '>=', $fromUtc)
            ->where('issued_at', '<', $untilUtc)
            ->orderBy('issued_at')
            ->orderBy('id')
            ->get(['id', 'contract_id', 'severity', 'issued_at', 'business_version']);
        $ncrsBySeverity = [];
        $ncrItems = [];
        foreach ($ncrRows as $ncr) {
            $contract = $activeContracts[$ncr->contract_id] ?? null;
            if ($contract === null) {
                continue;
            }
            $ncrsBySeverity[$ncr->severity] = ($ncrsBySeverity[$ncr->severity] ?? 0) + 1;
            $ncrItems[] = [
                'ref' => ['recordType' => 'manual-site-ncr', 'recordId' => $ncr->id, 'businessVersion' => (int) $ncr->business_version],
                'contractId' => $contract->id,
                'severity' => $ncr->severity,
                'source' => 'manual',
                'linkedInspectionId' => null,
                'issuedAt' => Carbon::parse($ncr->issued_at)->toISOString(),
            ];
        }
        $gradeDNcrs = $activeContracts === [] ? collect() : DB::table('site_ncrs')
            ->where('project_id', $projectId)
            ->whereIn('contract_id', array_keys($activeContracts))
            ->where(function ($query) use ($activeContracts): void {
                foreach ($activeContracts as $contract) {
                    $query->orWhere(function ($scoped) use ($contract): void {
                        $scoped->where('contract_id', $contract->id)
                            ->where('contract_business_version', $contract->businessVersion);
                    });
                }
            })
            ->whereExists(function ($source) use ($activeContracts, $activeHandovers): void {
                $source->selectRaw('1')
                    ->from('site_inspection_requests as source_ir')
                    ->whereColumn('source_ir.id', 'site_ncrs.inspection_request_id')
                    ->whereColumn('source_ir.project_id', 'site_ncrs.project_id')
                    ->whereColumn('source_ir.contract_id', 'site_ncrs.contract_id')
                    ->whereColumn('source_ir.contract_business_version', 'site_ncrs.contract_business_version')
                    ->where(function ($current) use ($activeContracts, $activeHandovers): void {
                        foreach ($activeContracts as $contract) {
                            $handover = $activeHandovers[$contract->id] ?? null;
                            if ($handover === null) {
                                continue;
                            }
                            $current->orWhere(function ($tuple) use ($contract, $handover): void {
                                $tuple->where('source_ir.contract_id', $contract->id)
                                    ->where('source_ir.contract_business_version', $contract->businessVersion)
                                    ->where('source_ir.handover_id', $handover->handoverId)
                                    ->where('source_ir.handover_revision_id', $handover->revisionId)
                                    ->where('source_ir.handover_business_version', $handover->businessVersion);
                            });
                        }
                    });
            })
            ->where('issued_at', '>=', $fromUtc)
            ->where('issued_at', '<', $untilUtc)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')
                ->from('site_grade_d_ncr_decisions')
                ->whereColumn('site_grade_d_ncr_decisions.ncr_id', 'site_ncrs.id')
                ->where('site_grade_d_ncr_decisions.decision', 'closed'))
            ->orderBy('issued_at')
            ->orderBy('id')
            ->get(['id', 'contract_id', 'inspection_request_id', 'issued_at', 'business_version']);
        foreach ($gradeDNcrs as $ncr) {
            $contract = $activeContracts[$ncr->contract_id] ?? null;
            if ($contract === null) {
                continue;
            }
            $ncrsBySeverity['unassigned'] = ($ncrsBySeverity['unassigned'] ?? 0) + 1;
            $ncrItems[] = [
                'ref' => ['recordType' => 'grade-d-site-ncr', 'recordId' => $ncr->id, 'businessVersion' => (int) $ncr->business_version],
                'contractId' => $contract->id,
                'severity' => null,
                'source' => 'grade-d',
                'linkedInspectionId' => $ncr->inspection_request_id,
                'issuedAt' => Carbon::parse($ncr->issued_at)->toISOString(),
            ];
        }
        usort($ncrItems, static fn (array $left, array $right): int => strcmp($left['issuedAt'], $right['issuedAt']) ?: strcmp($left['ref']['recordId'], $right['ref']['recordId']));
        if ($alertRule['criticalSeverityLabels'] !== null && $alertRule['alertAboveCount'] !== null) {
            $criticalLabels = array_map(static fn (string $label): string => mb_strtolower(trim($label)), $alertRule['criticalSeverityLabels']);
            $criticalNcrs = array_values(array_filter($ncrItems, static fn (array $ncr): bool => $ncr['source'] === 'manual'
                && in_array(mb_strtolower(trim((string) $ncr['severity'])), $criticalLabels, true)));
            if (count($criticalNcrs) > $alertRule['alertAboveCount']) {
                $alerts[] = [
                    'code' => 'critical-ncr-count',
                    'openCount' => count($criticalNcrs),
                    'alertAboveCount' => $alertRule['alertAboveCount'],
                    'sourceRefs' => array_column($criticalNcrs, 'ref'),
                ];
            }
        }

        return ['status' => 'ready', 'report' => [
            'projectId' => $projectId,
            'period' => ['from' => $fromDate, 'to' => $toDate, 'timeZone' => $timezone],
            'counts' => $counts,
            'consultantSla' => $sla,
            'openNcrsBySeverity' => $ncrsBySeverity,
            'alerts' => $alerts,
            'alertRule' => $alertRule,
            'inspections' => $inspectionItems,
            'openNcrs' => $ncrItems,
        ]];
    }

    private static function isValidSeverityLabels(mixed $labels): bool
    {
        if (! is_array($labels) || ! array_is_list($labels) || $labels === [] || count($labels) > 20) {
            return false;
        }
        $seen = [];
        foreach ($labels as $label) {
            if (! is_string($label) || $label !== trim($label) || $label === '' || mb_strlen($label) > 32) {
                return false;
            }
            $normalized = mb_strtolower(trim($label));
            if (isset($seen[$normalized])) {
                return false;
            }
            $seen[$normalized] = true;
        }

        return true;
    }

    /** @param list<string>|null $labels */
    private function hasValidAlertRuleProvenance(object $version, string $projectId, string $ownerCompanyId, ?array $labels, ?int $threshold): bool
    {
        try {
            $auditQuery = DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')->where('record_id', $version->id);
            if ($auditQuery->count() !== 1) {
                return false;
            }
            $audit = $auditQuery->first();
            if ($audit === null || $audit->actor_customer_account_id !== $version->configured_by_customer_account_id
                || $audit->company_id !== $ownerCompanyId || $audit->project_id !== $projectId
                || ! Carbon::parse($audit->occurred_at)->equalTo(Carbon::parse($version->configured_at))) {
                return false;
            }

            $metadata = json_decode($audit->metadata, true, flags: JSON_THROW_ON_ERROR);
            $commandId = is_array($metadata) ? ($metadata['commandId'] ?? null) : null;
            $role = is_array($metadata) ? ($metadata['role'] ?? null) : null;
            if (! is_string($commandId) || ! in_array($role, self::OWNER_ROLES, true)
                || ($metadata['settingsVersion'] ?? null) !== (int) $version->business_version
                || ($metadata['severityLabels'] ?? null) !== $labels
                || ($metadata['alertAboveCount'] ?? null) !== $threshold) {
                return false;
            }

            $command = DB::table('site_quality_alert_rule_commands')->where('command_id', $commandId)->first();
            if ($command === null || $command->project_id !== $projectId || $command->actor_customer_account_id !== $version->configured_by_customer_account_id
                || ! Carbon::parse($command->created_at)->equalTo(Carbon::parse($version->configured_at))) {
                return false;
            }
            $expectedSettings = [
                'businessVersion' => (int) $version->business_version,
                'criticalSeverityLabels' => $labels,
                'alertAboveCount' => $threshold,
            ];
            $settings = json_decode($command->result, true, flags: JSON_THROW_ON_ERROR);
            $fingerprint = hash('sha256', json_encode([$projectId, (int) $version->business_version - 1, $labels, $threshold], JSON_THROW_ON_ERROR));
            if (self::canonicalizeJson($settings) !== self::canonicalizeJson($expectedSettings)
                || ! hash_equals($command->command_fingerprint, $fingerprint)) {
                return false;
            }

            $eventQuery = DB::table('outbox_messages')->where('event_id', $audit->id);
            if ($eventQuery->count() !== 1
                || DB::table('outbox_messages')->where('aggregate_type', 'project-site-quality-alert-rule')->where('aggregate_id', $version->id)->count() !== 1) {
                return false;
            }
            $event = $eventQuery->first();
            if ($event === null || (int) $event->schema_version !== 1 || $event->event_type !== 'site.quality.alert-rule.configured'
                || $event->aggregate_type !== 'project-site-quality-alert-rule' || $event->aggregate_id !== $version->id
                || $event->scope_company_id !== $ownerCompanyId || $event->scope_project_id !== $projectId
                || ! Carbon::parse($event->occurred_at)->equalTo(Carbon::parse($version->configured_at))) {
                return false;
            }
            $payload = json_decode($event->payload, true, flags: JSON_THROW_ON_ERROR);

            return is_array($payload) && ($payload['projectId'] ?? null) === $projectId
                && ($payload['actorCustomerAccountId'] ?? null) === $version->configured_by_customer_account_id
                && self::canonicalizeJson($payload['settings'] ?? null) === self::canonicalizeJson($expectedSettings);
        } catch (\JsonException|\InvalidArgumentException) {
            return false;
        }
    }

    private static function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        if (! array_is_list($value)) {
            ksort($value);
        }
        foreach ($value as $key => $child) {
            $value[$key] = self::canonicalizeJson($child);
        }

        return $value;
    }
}
