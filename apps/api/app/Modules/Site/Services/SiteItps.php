<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\IdentityAccess\Services\AccountSignatures;
use App\Modules\Site\Itp\SiteItpLines;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Inspection and Test Plan of a contract (spec 341). The appointed consultant's site or resident engineer writes a
 * draft and issues it; every reader of the site forms (owner, awarded contractor, appointed consultant) reads the
 * issued versions. Issuing marks the previous issued version superseded and keeps it. A draft is seen only by the
 * consultant side, and there is at most one per contract.
 */
final readonly class SiteItps
{
    public function __construct(private SiteForms $forms, private AccountSignatures $signatures) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }
        $editor = $this->forms->actsAs($account, $contract, 'consultant');
        $rows = DB::table('contract_itp_plans')->where('contract_id', $contract->id)->orderByDesc('version_number')->get();
        $issued = $rows->first(static fn (stdClass $row): bool => $row->state === 'issued');
        $draft = $editor ? $rows->first(static fn (stdClass $row): bool => $row->state === 'draft') : null;

        return ['status' => 'ready', 'result' => [
            'canEdit' => $editor,
            'current' => $issued === null ? null : $this->present($issued),
            'draft' => $draft === null ? null : $this->present($draft),
            'history' => $rows->filter(static fn (stdClass $row): bool => $row->state !== 'draft')->map(fn (stdClass $row): array => [
                'id' => (string) $row->id, 'version' => (int) $row->version_number, 'state' => (string) $row->state,
                'issuedAt' => $this->iso($row->issued_at), 'issuedBy' => $this->name($row->issued_by_customer_account_id),
            ])->values()->all(),
        ]];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function read(User $user, string $contractId, string $planId): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        $row = DB::table('contract_itp_plans')->where('id', $planId)->first();
        if ($account === null || $contract === null || $row === null || $row->contract_id !== $contract->id
            || ! $this->forms->readsContract($account, $contract)
            || $row->state === 'draft' && ! $this->forms->actsAs($account, $contract, 'consultant')) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->present($row)];
    }

    /**
     * Starts the draft, from the lines of the issued version when there is one.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function createDraft(User $user, string $contractId): array
    {
        return DB::transaction(function () use ($user, $contractId): array {
            [$account, $contract] = $this->forms->context($user, $contractId, true);
            if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->forms->actsAs($account, $contract, 'consultant')) {
                return ['status' => 'denied'];
            }
            $rows = DB::table('contract_itp_plans')->where('contract_id', $contract->id)->lockForUpdate()->orderByDesc('version_number')->get();
            if ($rows->contains(static fn (stdClass $row): bool => $row->state === 'draft')) {
                return ['status' => 'conflict'];
            }
            $issued = $rows->first(static fn (stdClass $row): bool => $row->state === 'issued');
            $id = (string) Str::uuid();
            $now = now();
            DB::table('contract_itp_plans')->insert([
                'id' => $id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'version_number' => ((int) ($rows->first()->version_number ?? 0)) + 1, 'state' => 'draft',
                'title' => $issued === null ? 'Inspection and Test Plan' : (string) $issued->title,
                'lines' => $issued === null ? '[]' : (string) $issued->lines,
                'created_by_customer_account_id' => $account->id, 'created_by_company_id' => $account->company_id,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return ['status' => 'created', 'result' => $this->present($this->row($id))];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function save(User $user, string $contractId, string $planId, mixed $title, mixed $lines, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $planId, $expectedVersion, function (SiteContractSnapshot $contract) use ($title, $lines): array {
            $clean = SiteItpLines::normalize($lines);
            $title = is_string($title) ? trim($title) : null;
            if ($clean === null || $title === null || $title === '' || mb_strlen($title) > 200) {
                return ['status' => 'invalid'];
            }
            $clean = $this->withWorkItemCodes($clean, $contract);
            if ($clean === null) {
                return ['status' => 'invalid'];
            }

            return ['status' => 'ok', 'values' => ['title' => $title, 'lines' => json_encode($clean, JSON_THROW_ON_ERROR)]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function issue(User $user, string $contractId, string $planId, int $expectedVersion): array
    {
        return $this->mutate($user, $contractId, $planId, $expectedVersion, function (SiteContractSnapshot $contract, object $account, stdClass $plan): array {
            if (json_decode((string) $plan->lines, true) === []) {
                return ['status' => 'incomplete'];
            }
            $now = now();
            DB::table('contract_itp_plans')->where('contract_id', $contract->id)->where('state', 'issued')
                ->update(['state' => 'superseded', 'updated_at' => $now]);

            return ['status' => 'ok', 'values' => [
                'state' => 'issued', 'issued_by_customer_account_id' => $account->id,
                'issued_by_company_id' => $account->company_id, 'issued_at' => $now,
            ]];
        });
    }

    /**
     * @param  callable(SiteContractSnapshot,object,stdClass):array{status:string,values?:array<string,mixed>}  $change
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function mutate(User $user, string $contractId, string $planId, int $expectedVersion, callable $change): array
    {
        return DB::transaction(function () use ($user, $contractId, $planId, $expectedVersion, $change): array {
            [$account, $contract] = $this->forms->context($user, $contractId, true);
            $plan = DB::table('contract_itp_plans')->where('id', $planId)->lockForUpdate()->first();
            if ($account === null || $contract === null || $plan === null || $plan->contract_id !== $contract->id
                || ! $this->forms->readsContract($account, $contract)) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->forms->actsAs($account, $contract, 'consultant')) {
                return ['status' => 'denied'];
            }
            if ($plan->state !== 'draft') {
                return ['status' => 'locked'];
            }
            if ((int) $plan->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $outcome = $change($contract, $account, $plan);
            if ($outcome['status'] !== 'ok') {
                return ['status' => $outcome['status']];
            }
            DB::table('contract_itp_plans')->where('id', $planId)->update(($outcome['values'] ?? []) + [
                'record_version' => $expectedVersion + 1, 'updated_at' => now(),
            ]);

            return ['status' => 'saved', 'result' => $this->present($this->row($planId))];
        });
    }

    /**
     * Each "line" scope must name a BOQ line of this contract's current version; its code is stored with it.
     *
     * @param  list<array<string,mixed>>  $lines
     * @return list<array<string,mixed>>|null
     */
    private function withWorkItemCodes(array $lines, SiteContractSnapshot $contract): ?array
    {
        $ids = SiteItpLines::workItemIds($lines);
        $codes = $ids === [] ? [] : DB::table('contract_work_items')->where('contract_id', $contract->id)
            ->where('contract_business_version', $contract->businessVersion)->whereIn('id', $ids)->pluck('item_code', 'id')->all();
        foreach ($lines as $index => $line) {
            if ($line['scope'] !== 'line') {
                continue;
            }
            if (! isset($codes[$line['workItemId']])) {
                return null;
            }
            $lines[$index]['workItemCode'] = (string) $codes[$line['workItemId']];
        }

        return $lines;
    }

    private function row(string $id): stdClass
    {
        return DB::table('contract_itp_plans')->where('id', $id)->first() ?? new stdClass;
    }

    /** @return array<string,mixed> */
    private function present(stdClass $row): array
    {
        $issuer = $row->issued_by_customer_account_id === null ? null : (string) $row->issued_by_customer_account_id;

        return [
            'id' => (string) $row->id, 'contractId' => (string) $row->contract_id, 'version' => (int) $row->version_number,
            'state' => (string) $row->state, 'title' => (string) $row->title,
            'lines' => array_values((array) json_decode((string) $row->lines, true)),
            'issuedAt' => $this->iso($row->issued_at), 'issuedBy' => $this->name($issuer),
            'issuedBySignature' => $issuer === null ? null : ($this->signatures->imagesFor([$issuer])[$issuer] ?? null),
            'issuedByCompany' => $row->issued_by_company_id === null ? null
                : (string) (DB::table('companies')->where('id', $row->issued_by_company_id)->value('label') ?? ''),
            'recordVersion' => (int) $row->record_version,
        ];
    }

    private function name(?string $accountId): ?string
    {
        return $accountId === null ? null : (string) (DB::table('customer_accounts')->where('id', $accountId)->value('label') ?? '');
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
