<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\AccountSignatures;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Forms\SiteFormValues;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Site paper forms on a contract (owner request 2026-12-08). Who may act follows the person's existing role on the
 * contract, so no new grants are needed:
 *  - contractor side: the awarded company's Contractor Site Engineer or Site Manager;
 *  - consultant side: an appointed execution consultant's Site Engineer or Resident Engineer;
 *  - readers: anyone of the owner, the awarded contractor or an appointed consultant who may read the contract.
 * A draft is seen and changed only by the person who started it. Submitting gives the form its running number on the
 * contract for its type and locks its first part; the other side answers; for some types the opener then closes it.
 */
final readonly class SiteForms
{
    /** @var list<string> */
    private const CONTRACTOR_ROLES = ['contractor-site-engineer', 'contractor-site-manager'];

    /** @var list<string> */
    private const CONSULTANT_ROLES = ['execution-site-engineer', 'execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private AccountSignatures $signatures,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function create(User $user, string $contractId, string $type): array
    {
        $definition = SiteFormCatalogue::find($type);
        if ($definition === null) {
            return ['status' => 'unknown-type'];
        }

        return DB::transaction(function () use ($user, $contractId, $type, $definition): array {
            [$account, $contract] = $this->context($user, $contractId, true);
            if ($account === null || $contract === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->actsAs($account, $contract, $definition['opener'])) {
                return ['status' => 'denied'];
            }
            $id = (string) Str::uuid();
            $now = now();
            DB::table('site_forms')->insert([
                'id' => $id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'form_type' => $type,
                'form_number' => null, 'state' => 'draft', 'opener_party' => $definition['opener'],
                'content' => json_encode(SiteFormValues::normalize($definition['sections']['content'], []), JSON_THROW_ON_ERROR),
                'created_by_customer_account_id' => $account->id, 'created_by_company_id' => $account->company_id,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return ['status' => 'created', 'result' => $this->present($this->row($id), $account, $contract)];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function save(User $user, string $contractId, string $formId, mixed $content, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $formId, $expectedVersion, function (stdClass $form, array $definition, object $account, SiteContractSnapshot $contract) use ($content): array {
            if (! $this->isDraftAuthor($form, $account, $contract)) {
                return ['status' => $form->state === 'draft' ? 'inaccessible' : 'locked'];
            }
            $clean = SiteFormValues::normalize($definition['sections']['content'], $content);
            $clean = $clean === null ? null : $this->withContractWorkItems($definition['sections']['content'], $clean, $contract);
            if ($clean === null) {
                return ['status' => 'invalid'];
            }

            return ['status' => 'ok', 'values' => ['content' => json_encode($clean, JSON_THROW_ON_ERROR)]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>,missing?:list<string>} */
    public function submit(User $user, string $contractId, string $formId, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $formId, $expectedVersion, function (stdClass $form, array $definition, object $account, SiteContractSnapshot $contract): array {
            if (! $this->isDraftAuthor($form, $account, $contract)) {
                return ['status' => $form->state === 'draft' ? 'inaccessible' : 'locked'];
            }
            $content = (array) json_decode((string) $form->content, true);
            $missing = SiteFormValues::missingRequired($definition['sections']['content'], $content);
            if ($missing !== []) {
                return ['status' => 'incomplete', 'missing' => $missing];
            }
            $last = DB::table('site_forms')->where('contract_id', $contract->id)->where('form_type', $form->form_type)
                ->whereNotNull('form_number')->max('form_number'); // the contract row is locked, so numbers cannot race

            return ['status' => 'ok', 'values' => ['state' => 'submitted', 'form_number' => ((int) $last) + 1, 'submitted_at' => now()]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>,missing?:list<string>} */
    public function reply(User $user, string $contractId, string $formId, mixed $reply, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $formId, $expectedVersion, function (stdClass $form, array $definition, object $account, SiteContractSnapshot $contract) use ($reply): array {
            if ($definition['responder'] === null || $form->state !== 'submitted') {
                return ['status' => $this->canRead($form, $account, $contract) ? 'locked' : 'inaccessible'];
            }
            if (! $this->actsAs($account, $contract, $definition['responder'])) {
                return ['status' => $this->canRead($form, $account, $contract) ? 'denied' : 'inaccessible'];
            }
            $clean = SiteFormValues::normalize($definition['sections']['reply'], $reply);
            if ($clean === null) {
                return ['status' => 'invalid'];
            }
            $missing = SiteFormValues::missingRequired($definition['sections']['reply'], $clean);
            if ($missing !== []) {
                return ['status' => 'incomplete', 'missing' => $missing];
            }

            return ['status' => 'ok', 'values' => [
                'state' => 'answered', 'reply' => json_encode($clean, JSON_THROW_ON_ERROR), 'replied_at' => now(),
                'replied_by_customer_account_id' => $account->id, 'replied_by_company_id' => $account->company_id,
            ]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>,missing?:list<string>} */
    public function close(User $user, string $contractId, string $formId, mixed $close, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $formId, $expectedVersion, function (stdClass $form, array $definition, object $account, SiteContractSnapshot $contract) use ($close): array {
            if (! $definition['closes'] || $form->state !== 'answered') {
                return ['status' => $this->canRead($form, $account, $contract) ? 'locked' : 'inaccessible'];
            }
            if (! $this->actsAs($account, $contract, $definition['opener'])) {
                return ['status' => $this->canRead($form, $account, $contract) ? 'denied' : 'inaccessible'];
            }
            $clean = SiteFormValues::normalize($definition['sections']['close'], $close);
            if ($clean === null) {
                return ['status' => 'invalid'];
            }
            $missing = SiteFormValues::missingRequired($definition['sections']['close'], $clean);
            if ($missing !== []) {
                return ['status' => 'incomplete', 'missing' => $missing];
            }

            return ['status' => 'ok', 'values' => [
                'state' => 'closed', 'close' => json_encode($clean, JSON_THROW_ON_ERROR), 'closed_at' => now(),
                'closed_by_customer_account_id' => $account->id, 'closed_by_company_id' => $account->company_id,
            ]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function read(User $user, string $contractId, string $formId): array
    {
        [$account, $contract] = $this->context($user, $contractId, false);
        if ($account === null || $contract === null) {
            return ['status' => 'inaccessible'];
        }
        $form = $this->row($formId);
        if ($form === null || $form->contract_id !== $contract->id || ! $this->canRead($form, $account, $contract)) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->present($form, $account, $contract)];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function list(User $user, string $contractId, ?string $type): array
    {
        [$account, $contract] = $this->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }
        $asContractor = $this->actsAs($account, $contract, 'contractor');
        $asConsultant = $this->actsAs($account, $contract, 'consultant');
        $query = DB::table('site_forms')->where('contract_id', $contract->id)
            ->where(fn ($q) => $q->where('state', '!=', 'draft')->orWhere('created_by_customer_account_id', $account->id))
            ->orderByDesc('created_at')->limit(500);
        if ($type !== null) {
            $query->where('form_type', $type);
        }
        $names = [];
        $items = [];
        foreach ($query->get() as $form) {
            $definition = SiteFormCatalogue::find((string) $form->form_type);
            if ($definition === null) {
                continue;
            }
            $waitingParty = match ($form->state) {
                'submitted' => $definition['responder'],
                'answered' => $definition['closes'] ? $definition['opener'] : null,
                default => null,
            };
            $items[] = [
                'id' => $form->id, 'formType' => $form->form_type, 'formNumber' => $form->form_number === null ? null : (int) $form->form_number,
                'state' => $form->state, 'summary' => $this->summary($definition, (array) json_decode((string) $form->content, true)),
                'createdBy' => $names[$form->created_by_customer_account_id] ??= $this->person($form->created_by_customer_account_id, $form->created_by_company_id),
                'createdAt' => $this->iso($form->created_at), 'submittedAt' => $this->iso($form->submitted_at),
                'repliedAt' => $this->iso($form->replied_at), 'closedAt' => $this->iso($form->closed_at),
                'waitingOn' => $waitingParty,
                'waitingOnMe' => $waitingParty === 'contractor' && $asContractor || $waitingParty === 'consultant' && $asConsultant,
            ];
        }

        return ['status' => 'ready', 'result' => [
            'forms' => $items,
            'canOpen' => ['contractor' => $asContractor, 'consultant' => $asConsultant],
        ]];
    }

    /**
     * @param  callable(stdClass,array<string,mixed>,object,SiteContractSnapshot):array<string,mixed>  $change
     * @return array{status:string,result?:array<string,mixed>,missing?:list<string>}
     */
    private function mutate(User $user, string $contractId, string $formId, int $expectedVersion, callable $change): array
    {
        return DB::transaction(function () use ($user, $contractId, $formId, $expectedVersion, $change): array {
            [$account, $contract] = $this->context($user, $contractId, true);
            if ($account === null || $contract === null) {
                return ['status' => 'inaccessible'];
            }
            $form = DB::table('site_forms')->where('id', $formId)->lockForUpdate()->first();
            $definition = $form === null ? null : SiteFormCatalogue::find((string) $form->form_type);
            if ($form === null || $definition === null || $form->contract_id !== $contract->id) {
                return ['status' => 'inaccessible'];
            }
            $outcome = $change($form, $definition, $account, $contract);
            if ($outcome['status'] !== 'ok') {
                return array_intersect_key($outcome, ['status' => true, 'missing' => true]);
            }
            if ((int) $form->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            DB::table('site_forms')->where('id', $formId)->update($outcome['values'] + [
                'record_version' => $expectedVersion + 1, 'updated_at' => now(),
            ]);

            return ['status' => 'saved', 'result' => $this->present($this->row($formId), $account, $contract)];
        });
    }

    /**
     * The contract's bill of quantities lines (current version) for the BOQ item picker on the forms.
     *
     * @return list<array{id:string,code:string,description:string,unit:string|null,discipline:string,quantity:string}>|null
     */
    public function workItems(User $user, string $contractId): ?array
    {
        $contract = $this->readableContract($user, $contractId);
        if ($contract === null) {
            return null;
        }

        return DB::table('contract_work_items')->where('contract_id', $contract->id)
            ->where('contract_business_version', $contract->businessVersion)->orderBy('item_code')
            ->get(['id', 'item_code', 'description', 'unit', 'discipline', 'contracted_quantity'])
            ->map(static fn (stdClass $row): array => [
                'id' => (string) $row->id, 'code' => (string) $row->item_code, 'description' => (string) $row->description,
                'unit' => $row->unit === null ? null : (string) $row->unit, 'discipline' => (string) $row->discipline,
                'quantity' => (string) $row->contracted_quantity,
            ])->values()->all();
    }

    /**
     * Checks that each chosen BOQ line belongs to this contract and stores its real code; null when one does not.
     *
     * @param  list<array<string,mixed>>  $fields
     * @param  array<string,mixed>  $values
     * @return array<string,mixed>|null
     */
    private function withContractWorkItems(array $fields, array $values, SiteContractSnapshot $contract): ?array
    {
        $ids = SiteFormValues::workItemIds($fields, $values);
        if ($ids === []) {
            return $values;
        }
        $codes = DB::table('contract_work_items')->where('contract_id', $contract->id)->whereIn('id', $ids)->pluck('item_code', 'id')->all();
        foreach ($fields as $field) {
            $value = $values[$field['key']] ?? null;
            if ($field['kind'] !== 'workItem' || ! is_array($value)) {
                continue;
            }
            if (! isset($codes[$value['id']])) {
                return null;
            }
            $values[$field['key']] = ['id' => $value['id'], 'code' => (string) $codes[$value['id']]];
        }

        return $values;
    }

    /** The contract when the person is one of its readers (owner, awarded contractor or appointed consultant). */
    public function readableContract(User $user, string $contractId): ?SiteContractSnapshot
    {
        [$account, $contract] = $this->context($user, $contractId, false);

        return $account !== null && $contract !== null && $this->readsContract($account, $contract) ? $contract : null;
    }

    /** @return array{0:object|null,1:SiteContractSnapshot|null} */
    public function context(User $user, string $contractId, bool $forUpdate): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $forUpdate ? $this->contracts->contractForSiteForUpdate($contractId) : $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
            return [$account, null];
        }

        return [$account, $contract];
    }

    public function actsAs(object $account, SiteContractSnapshot $contract, string $party): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($party === 'contractor') {
            return $account->company_id === $contract->awardedCompanyId && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::None, now(), self::CONTRACTOR_ROLES, phase: 'Execution',
            ));
        }

        return $party === 'consultant' && $account->company_id !== $contract->ownerCompanyId && $account->company_id !== $contract->awardedCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::Execution, now(), self::CONSULTANT_ROLES, phase: 'Execution',
            ));
    }

    /** Owner, awarded contractor or appointed consultant staff who may read the contract (owner staff may also hold only the daily-report read). */
    public function readsContract(object $account, SiteContractSnapshot $contract): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $allows = fn (string $permission, AppointmentRequirement $requirement): bool => $this->access->allows(new ScopedAccessRequest(
            $account->id, $permission, $scope, $requirement, now(), phase: 'Execution',
        ));
        if ($account->company_id === $contract->ownerCompanyId) {
            return $allows('contract.read', AppointmentRequirement::None) || $allows('site.daily-report.read', AppointmentRequirement::None);
        }
        if ($account->company_id === $contract->awardedCompanyId) {
            return $allows('contract.read', AppointmentRequirement::None);
        }

        return $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $allows('contract.read', AppointmentRequirement::Execution);
    }

    private function canRead(stdClass $form, object $account, SiteContractSnapshot $contract): bool
    {
        return $form->state === 'draft' ? $this->isDraftAuthor($form, $account, $contract) : $this->readsContract($account, $contract);
    }

    private function isDraftAuthor(stdClass $form, object $account, SiteContractSnapshot $contract): bool
    {
        return $form->state === 'draft' && $form->created_by_customer_account_id === $account->id
            && $form->created_by_company_id === $account->company_id && $this->actsAs($account, $contract, (string) $form->opener_party);
    }

    private function row(string $id): ?stdClass
    {
        return DB::table('site_forms')->where('id', $id)->first();
    }

    /** @return array<string,mixed> */
    private function present(?stdClass $form, object $account, SiteContractSnapshot $contract): array
    {
        if ($form === null) {
            return [];
        }
        $definition = SiteFormCatalogue::find((string) $form->form_type) ?? ['sections' => ['content' => [], 'reply' => [], 'close' => []], 'responder' => null, 'closes' => false, 'opener' => 'contractor'];
        // Each person's own signature image goes on the line of the step they did (owner request 2026-12-09).
        $signed = $this->signatures->imagesFor(array_values(array_filter([
            $form->created_by_customer_account_id, $form->replied_by_customer_account_id, $form->closed_by_customer_account_id,
        ], 'is_string')));
        $part = fn (?string $json, string $section): ?object => $json === null ? null
            : $this->objectify($definition['sections'][$section], (array) json_decode($json, true));

        return [
            'id' => $form->id, 'projectId' => $form->project_id, 'contractId' => $form->contract_id, 'formType' => $form->form_type,
            'formNumber' => $form->form_number === null ? null : (int) $form->form_number, 'state' => $form->state,
            'recordVersion' => (int) $form->record_version,
            'content' => $part((string) $form->content, 'content'), 'reply' => $part($form->reply, 'reply'), 'close' => $part($form->close, 'close'),
            'createdBy' => $this->person($form->created_by_customer_account_id, $form->created_by_company_id) + ['signature' => $form->state === 'draft' ? null : ($signed[$form->created_by_customer_account_id] ?? null)],
            'repliedBy' => $form->replied_by_customer_account_id === null ? null : $this->person($form->replied_by_customer_account_id, $form->replied_by_company_id) + ['signature' => $signed[$form->replied_by_customer_account_id] ?? null],
            'closedBy' => $form->closed_by_customer_account_id === null ? null : $this->person($form->closed_by_customer_account_id, $form->closed_by_company_id) + ['signature' => $signed[$form->closed_by_customer_account_id] ?? null],
            'createdAt' => $this->iso($form->created_at), 'submittedAt' => $this->iso($form->submitted_at),
            'repliedAt' => $this->iso($form->replied_at), 'closedAt' => $this->iso($form->closed_at),
            'can' => [
                'edit' => $this->isDraftAuthor($form, $account, $contract),
                'reply' => $form->state === 'submitted' && $definition['responder'] !== null && $this->actsAs($account, $contract, $definition['responder']),
                'close' => $form->state === 'answered' && $definition['closes'] && $this->actsAs($account, $contract, $definition['opener']),
            ],
        ];
    }

    /**
     * JSON objects stay objects when empty (PHP decodes "{}" to []).
     *
     * @param  list<array<string,mixed>>  $fields
     * @param  array<string,mixed>  $values
     */
    private function objectify(array $fields, array $values): object
    {
        foreach ($fields as $field) {
            if (in_array($field['kind'], ['counts', 'checklist'], true)) {
                $values[$field['key']] = (object) ($values[$field['key']] ?? []);
            }
        }

        return (object) $values;
    }

    /**
     * @param  array<string,mixed>  $definition
     * @param  array<string,mixed>  $content
     */
    private function summary(array $definition, array $content): ?string
    {
        foreach ($definition['sections']['content'] as $field) {
            $value = $content[$field['key']] ?? null;
            if (in_array($field['kind'], ['text', 'longtext'], true) && is_string($value)) {
                return mb_substr($value, 0, 140);
            }
        }

        return null;
    }

    /** @return array{name:string,company:string} */
    private function person(?string $accountId, ?string $companyId): array
    {
        return [
            'name' => (string) (DB::table('customer_accounts')->where('id', $accountId)->value('label') ?? ''),
            'company' => (string) (DB::table('companies')->where('id', $companyId)->value('label') ?? ''),
        ];
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
