<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The Owner Project Manager appoints, and may end, the Execution Consultant company of a contract
 * (owner decision 2026-12-01). The appointment is effective only while the contract is Active, which
 * is what lets that company's staff (Resident Engineer, quantity surveyor, ...) hold Execution roles.
 */
final readonly class ExecutionConsultantAppointments
{
    public const PERMISSION = 'contract.execution-appointment.manage';

    public const MANAGER_ROLES = ['owner-project-manager'];

    private const DEFAULT_YEARS = 3;

    private const MAX_YEARS = 8;

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @return array{status:string,items?:list<array<string,mixed>>,can_manage?:bool} */
    public function list(User $user, string $contractId): array
    {
        $context = $this->context($user, $contractId, false);
        $canManage = ! is_string($context);
        // The owner CEO may look at the appointments (owner decision 16 Dec) but not change them.
        if ($context === 'denied' && $this->ownerCeoMayView($user, $contractId)) {
            $context = 'view';
        }
        if (is_string($context) && $context !== 'view') {
            return ['status' => $context];
        }
        $items = DB::table('execution_appointments as appointment')
            ->join('companies', 'companies.id', '=', 'appointment.company_id')
            ->where('appointment.contract_id', $contractId)
            ->orderByDesc('appointment.created_at')
            ->get(['appointment.*', 'companies.label as company_label'])
            ->map(fn (object $row): array => $this->present($row))->all();

        return ['status' => 'ok', 'items' => $items, 'can_manage' => $canManage];
    }

    private function ownerCeoMayView(User $user, string $contractId): bool
    {
        $contract = DB::table('contracts')->where('id', $contractId)->first(['project_id', 'owner_company_id', 'state']);
        $account = $this->authority->customerAccountFor($user);
        if ($contract === null || $account === null || $account->company_id !== $contract->owner_company_id) {
            return false;
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $account->id, 'contract.read', ScopedGrantScope::contract((string) $contract->project_id, $contractId),
            AppointmentRequirement::None, now(), ['owner-ceo'], phase: 'Contracts', recordState: (string) $contract->state,
        )) !== [];
    }

    /** @return array{status:string,item?:array<string,mixed>} */
    public function appoint(User $user, string $contractId, string $consultantCompanyId, ?CarbonImmutable $until): array
    {
        $now = CarbonImmutable::now('UTC');
        $until = ($until ?? $now->addYears(self::DEFAULT_YEARS))->utc()->setMicroseconds(0);
        if ($until->lte($now) || $until->gt($now->addYears(self::MAX_YEARS))) {
            return ['status' => 'invalid-period'];
        }

        /** @var array{status:string,item?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $consultantCompanyId, $until, $now): array {
            $context = $this->context($user, $contractId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            if (! in_array($context['state'], ['Draft', 'Active'], true)) {
                return ['status' => 'contract-closed'];
            }
            $company = DB::table('companies')->where('id', $consultantCompanyId)->first(['id', 'label', 'company_types', 'status']);
            if ($company === null || $company->status !== 'active' || ! str_contains((string) $company->company_types, '"Consultant"')) {
                return ['status' => 'invalid-company'];
            }

            $existing = DB::table('execution_appointments')
                ->where('contract_id', $contractId)->where('company_id', $consultantCompanyId)->where('status', 'active')
                ->where('effective_until', '>', $now)->lockForUpdate()->first();
            if ($existing !== null) {
                $existing->company_label = $company->label;

                return ['status' => 'exists', 'item' => $this->present($existing)];
            }

            $id = (string) Str::uuid();
            DB::table('execution_appointments')->insert([
                'id' => $id, 'project_id' => $context['project_id'], 'contract_id' => $contractId, 'company_id' => $consultantCompanyId,
                'effective_from' => $now, 'effective_until' => $until, 'status' => 'active', 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->record('appointed', $id, $contractId, $consultantCompanyId, $context, $now);
            // Spec 369 part 2: the company's team gets its access here by itself.
            \App\Modules\IdentityAccess\Services\TeamAccessSync::later($consultantCompanyId);
            $row = DB::table('execution_appointments')->where('id', $id)->first();

            return ['status' => 'created', 'item' => $this->present((object) [...(array) $row, 'company_label' => $company->label])];
        });

        return $result;
    }

    /** @return array{status:string,item?:array<string,mixed>} */
    public function end(User $user, string $contractId, string $appointmentId): array
    {
        /** @var array{status:string,item?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $appointmentId): array {
            $context = $this->context($user, $contractId, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            $row = DB::table('execution_appointments')->where('id', $appointmentId)->where('contract_id', $contractId)->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'not-found'];
            }
            $label = (string) DB::table('companies')->where('id', $row->company_id)->value('label');
            if ($row->status === 'active') {
                $now = CarbonImmutable::now('UTC');
                DB::table('execution_appointments')->where('id', $appointmentId)->update([
                    'status' => 'revoked', 'effective_until' => $now, 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now,
                ]);
                $this->record('ended', $appointmentId, $contractId, (string) $row->company_id, $context, $now);
                $row = DB::table('execution_appointments')->where('id', $appointmentId)->first();
            }

            return ['status' => 'ended', 'item' => $this->present((object) [...(array) $row, 'company_label' => $label])];
        });

        return $result;
    }

    /** @return array{account_id:string,role:string,owner_company_id:string,project_id:string,state:string}|string a denial status when not allowed */
    private function context(User $user, string $contractId, bool $lock): array|string
    {
        $query = DB::table('contracts')->where('id', $contractId);
        $contract = ($lock ? $query->lockForUpdate() : $query)->first(['id', 'project_id', 'owner_company_id', 'state']);
        if ($contract === null) {
            return 'inaccessible';
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->company_id !== $contract->owner_company_id) {
            return 'denied';
        }
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $account->id, self::PERMISSION, ScopedGrantScope::contract((string) $contract->project_id, $contractId),
            AppointmentRequirement::None, now(), self::MANAGER_ROLES, phase: 'Contracts', recordState: (string) $contract->state,
        ));
        if ($roles === []) {
            return 'denied';
        }

        return [
            'account_id' => $account->id, 'role' => $roles[0], 'owner_company_id' => (string) $contract->owner_company_id,
            'project_id' => (string) $contract->project_id, 'state' => (string) $contract->state,
        ];
    }

    /** @param array{account_id:string,role:string,owner_company_id:string,project_id:string,state:string} $context */
    private function record(string $action, string $appointmentId, string $contractId, string $companyId, array $context, CarbonImmutable $at): void
    {
        DB::table('consultant_appointment_audits')->insert([
            'id' => (string) Str::uuid(), 'kind' => 'execution', 'appointment_id' => $appointmentId, 'project_id' => $context['project_id'], 'contract_id' => $contractId,
            'consultant_company_id' => $companyId, 'action' => $action, 'actor_customer_account_id' => $context['account_id'],
            'role_reference' => $context['role'], 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(), 'event_type' => 'contracts.execution-appointment.'.$action, 'schema_version' => 1,
            'aggregate_type' => 'execution-appointment', 'aggregate_id' => $appointmentId, 'scope_company_id' => $context['owner_company_id'],
            'scope_project_id' => $context['project_id'],
            'payload' => json_encode(['appointment_id' => $appointmentId, 'contract_id' => $contractId, 'consultant_company_id' => $companyId, 'actor_customer_account_id' => $context['account_id'], 'role_reference' => $context['role']], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @return array<string,mixed> */
    private function present(object $row): array
    {
        $now = CarbonImmutable::now('UTC');
        $from = CarbonImmutable::parse((string) $row->effective_from, 'UTC');
        $until = CarbonImmutable::parse((string) $row->effective_until, 'UTC');
        $effective = $row->status === 'active' && $until->gt($now) && $from->lte($now);

        return [
            'appointment_id' => $row->id,
            'consultant_company_id' => $row->company_id,
            'consultant_company_label' => $row->company_label,
            'status' => $effective ? 'active' : ($row->status === 'active' ? 'expired' : 'ended'),
            'effective_from' => $from->toAtomString(),
            'effective_until' => $until->toAtomString(),
        ];
    }
}
