<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The Owner Project Manager appoints, and may end, the Design Consultant company of a project
 * (owner decision 2026-12-01). An active appointment is what lets that company's staff hold
 * Design roles on the project; ending it removes that effect immediately.
 */
final readonly class DesignConsultantAppointments
{
    public const PERMISSION = 'project.design-appointment.manage';

    public const MANAGER_ROLES = ['owner-project-manager'];

    /** Roles the appointed company may staff on the project. */
    public const AUTHORISED_ROLE_IDS = [
        'consultant-project-director',
        'consultant-discipline-engineer',
        'consultant-document-controller',
        'design-project-director',
        'design-lead-architect',
        'design-discipline-engineer',
        'design-document-controller',
    ];

    private const DEFAULT_YEARS = 2;

    private const MAX_YEARS = 5;

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function list(User $user, string $projectId): array
    {
        $context = $this->context($user, $projectId, false);
        if (is_string($context)) {
            return ['status' => $context];
        }
        $items = DB::table('design_appointments as appointment')
            ->join('companies', 'companies.id', '=', 'appointment.consultant_company_id')
            ->where('appointment.project_id', $projectId)
            ->orderByDesc('appointment.created_at')
            ->get(['appointment.*', 'companies.label as company_label'])
            ->map(fn (object $row): array => $this->present($row))->all();

        return ['status' => 'ok', 'items' => $items];
    }

    /** @return array{status:string,item?:array<string,mixed>} */
    public function appoint(User $user, string $projectId, string $consultantCompanyId, ?CarbonImmutable $until): array
    {
        $now = CarbonImmutable::now('UTC');
        $until = ($until ?? $now->addYears(self::DEFAULT_YEARS))->utc()->setMicroseconds(0);
        if ($until->lte($now) || $until->gt($now->addYears(self::MAX_YEARS))) {
            return ['status' => 'invalid-period'];
        }

        /** @var array{status:string,item?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $projectId, $consultantCompanyId, $until, $now): array {
            $context = $this->context($user, $projectId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            $company = DB::table('companies')->where('id', $consultantCompanyId)->first(['id', 'label', 'company_types', 'status']);
            if ($company === null || $company->status !== 'active' || ! str_contains((string) $company->company_types, '"Consultant"')) {
                return ['status' => 'invalid-company'];
            }

            $existing = DB::table('design_appointments')
                ->where('project_id', $projectId)->where('consultant_company_id', $consultantCompanyId)->where('status', 'active')
                ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)->lockForUpdate()->first();
            if ($existing !== null) {
                $existing->company_label = $company->label;

                return ['status' => 'exists', 'item' => $this->present($existing)];
            }

            $id = (string) Str::uuid();
            DB::table('design_appointments')->insert([
                'id' => $id, 'project_id' => $projectId, 'consultant_company_id' => $consultantCompanyId,
                'source_agreement_ref' => 'in-app:owner-appointment', 'source_ref' => 'in-app:'.$context['account_id'],
                'effective_from' => $now, 'effective_until' => $until, 'status' => 'active',
                'authorised_role_ids' => json_encode(self::AUTHORISED_ROLE_IDS, JSON_THROW_ON_ERROR),
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->record('appointed', $id, $projectId, $consultantCompanyId, $context, $now);
            // Spec 369 part 2: the company's team gets its access here by itself.
            \App\Modules\IdentityAccess\Services\TeamAccessSync::later($consultantCompanyId);
            $row = DB::table('design_appointments')->where('id', $id)->first();

            return ['status' => 'created', 'item' => $this->present((object) [...(array) $row, 'company_label' => $company->label])];
        });

        return $result;
    }

    /** @return array{status:string,item?:array<string,mixed>} */
    public function end(User $user, string $projectId, string $appointmentId): array
    {
        /** @var array{status:string,item?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $projectId, $appointmentId): array {
            $context = $this->context($user, $projectId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            $row = DB::table('design_appointments')->where('id', $appointmentId)->where('project_id', $projectId)->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'not-found'];
            }
            $label = (string) DB::table('companies')->where('id', $row->consultant_company_id)->value('label');
            if ($row->status === 'active') {
                $now = CarbonImmutable::now('UTC');
                DB::table('design_appointments')->where('id', $appointmentId)->update([
                    'status' => 'ended', 'effective_until' => $now, 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now,
                ]);
                $this->record('ended', $appointmentId, $projectId, (string) $row->consultant_company_id, $context, $now);
                $row = DB::table('design_appointments')->where('id', $appointmentId)->first();
            }

            return ['status' => 'ended', 'item' => $this->present((object) [...(array) $row, 'company_label' => $label])];
        });

        return $result;
    }

    /** @return array{account_id:string,role:string,owner_company_id:string}|string a denial status when not allowed */
    private function context(User $user, string $projectId, bool $lock): array|string
    {
        $query = DB::table('projects')->where('id', $projectId);
        $project = ($lock ? $query->lockForUpdate() : $query)->first(['id', 'owner_company_id']);
        if ($project === null) {
            return 'inaccessible';
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->company_id !== $project->owner_company_id) {
            return 'denied';
        }
        $role = $this->authority->roleForProjectAction($user, self::PERMISSION, $projectId, AppointmentRequirement::None, self::MANAGER_ROLES);
        if ($role === null) {
            return 'denied';
        }

        return ['account_id' => $account->id, 'role' => $role, 'owner_company_id' => (string) $project->owner_company_id];
    }

    /** @param array{account_id:string,role:string,owner_company_id:string} $context */
    private function record(string $action, string $appointmentId, string $projectId, string $companyId, array $context, CarbonImmutable $at): void
    {
        DB::table('consultant_appointment_audits')->insert([
            'id' => (string) Str::uuid(), 'kind' => 'design', 'appointment_id' => $appointmentId, 'project_id' => $projectId, 'contract_id' => null,
            'consultant_company_id' => $companyId, 'action' => $action, 'actor_customer_account_id' => $context['account_id'],
            'role_reference' => $context['role'], 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        $eventId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'design.consultant-appointment.'.$action, 'schema_version' => 1,
            'aggregate_type' => 'design-appointment', 'aggregate_id' => $appointmentId, 'scope_company_id' => $context['owner_company_id'], 'scope_project_id' => $projectId,
            'payload' => json_encode(['appointment_id' => $appointmentId, 'project_id' => $projectId, 'consultant_company_id' => $companyId, 'actor_customer_account_id' => $context['account_id'], 'role_reference' => $context['role']], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @return array<string,mixed> */
    private function present(object $row): array
    {
        $from = CarbonImmutable::parse((string) $row->effective_from, 'UTC');
        $until = CarbonImmutable::parse((string) $row->effective_until, 'UTC');
        $effective = $row->status === 'active' && $until->gt(CarbonImmutable::now('UTC')) && $from->lte(CarbonImmutable::now('UTC'));

        return [
            'appointment_id' => $row->id,
            'consultant_company_id' => $row->consultant_company_id,
            'consultant_company_label' => $row->company_label,
            'status' => $effective ? 'active' : ($row->status === 'active' ? 'expired' : 'ended'),
            'effective_from' => $from->toAtomString(),
            'effective_until' => $until->toAtomString(),
        ];
    }
}
