<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\CompanyRates\PlannedMaterials;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Site\Services\MaterialSubmittalApprovals;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Parts 2 and 3 of Purchasing (spec 364): site asks for material on a signed BOQ line, and one person of the same
 * company approves the need and the quantity. No money here, and nothing any other company can read.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class MaterialRequests
{
    private const WRITERS = [PurchasingAccess::ENGINEER, PurchasingAccess::MANAGER];

    private const LINKERS = [PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER, PurchasingAccess::MANAGER];

    public function __construct(
        private PurchasingAccess $access,
        private MaterialNeeds $needs,
        private PlannedMaterials $planned,
        private MaterialSubmittalApprovals $submittals,
        private PurchasingHistory $history,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        $member = $this->access->contract($user, $contractId);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => $this->present($member)];
    }

    /** The company's library items a BOQ line can be linked to: names, units and materials, never a cost.
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function libraryItems(User $user, string $contractId): array
    {
        $member = $this->access->contract($user, $contractId);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->holds($member, self::LINKERS)) {
            return ['status' => 'denied'];
        }

        return ['status' => 'ready', 'result' => ['items' => array_values(array_map(static fn (array $item): array => [
            'id' => $item['id'], 'code' => $item['code'], 'nameEn' => $item['nameEn'], 'nameAr' => $item['nameAr'], 'unit' => $item['unit'],
            'materials' => array_column($item['materials'], 'name'),
        ], $this->planned->forCompany($member['companyId'])))]];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function link(User $user, string $contractId, string $workItemId, ?string $rateItemId, bool $unitsConfirmed): array
    {
        return DB::transaction(function () use ($user, $contractId, $workItemId, $rateItemId, $unitsConfirmed): array {
            $member = $this->access->contract($user, $contractId, true);
            if ($member === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->holds($member, self::LINKERS)) {
                return ['status' => 'denied'];
            }
            $line = $this->boqLine($member['contract'], $workItemId);
            if ($line === null) {
                return ['status' => 'invalid'];
            }
            $where = ['contract_id' => $member['contract']->id, 'company_id' => $member['companyId'], 'item_code' => $line->item_code];
            if ($rateItemId === null) {
                DB::table('purchasing_boq_links')->where($where)->delete();
            } else {
                $item = $this->planned->forCompany($member['companyId'], [$rateItemId])[$rateItemId] ?? null;
                if ($item === null || $item['materials'] === []) {
                    return ['status' => 'invalid'];
                }
                // The need is BOQ quantity × quantity per unit, so both must be measured in the same unit.
                if (! $unitsConfirmed && PurchasingText::key((string) $line->unit) !== PurchasingText::key($item['unit'])) {
                    return ['status' => 'units-differ'];
                }
                $now = now();
                $values = ['rate_item_id' => $rateItemId, 'linked_by_customer_account_id' => $member['accountId'], 'updated_at' => $now];
                if (DB::table('purchasing_boq_links')->where($where)->update($values) === 0 && DB::table('purchasing_boq_links')->where($where)->doesntExist()) {
                    DB::table('purchasing_boq_links')->insert($where + $values + ['id' => (string) Str::uuid(), 'created_at' => $now]);
                }
            }
            $this->history->record($member['companyId'], 'boq-links', $member['contract']->id, $rateItemId === null ? 'unlinked' : 'linked',
                ['itemCode' => $line->item_code, 'rateItemId' => $rateItemId], $member['accountId']);

            return ['status' => 'ready', 'result' => $this->present($member)];
        });
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function send(User $user, string $contractId, string $requestId, array $input): array
    {
        $values = MaterialRequestInput::read($input);
        $savedOnPhone = array_key_exists('savedOnPhoneAt', $input);

        return DB::transaction(function () use ($user, $contractId, $requestId, $input, $values, $savedOnPhone): array {
            // The contract row lock keeps the running number and the order of sending free of races.
            $member = $this->access->contract($user, $contractId, true);
            if ($member === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->holds($member, self::WRITERS)) {
                return ['status' => 'denied'];
            }
            if ($values === null) {
                return ['status' => 'invalid'];
            }
            $hash = hash('sha256', json_encode($values, JSON_THROW_ON_ERROR));
            $existing = DB::table('purchasing_material_requests')->where('id', $requestId)->first();
            if ($existing !== null) {
                // The phone may resend after a lost answer: the same request again is answered, never filed twice.
                return $existing->contract_id === $member['contract']->id && $existing->requested_by_customer_account_id === $member['accountId']
                    && hash_equals((string) $existing->payload_sha256, $hash)
                    ? ['status' => 'ready', 'result' => ['requestId' => $requestId] + $this->present($member)]
                    : ['status' => 'conflict'];
            }
            $prepared = $this->prepare($member, $values, $savedOnPhone);
            if (isset($prepared['status'])) {
                return $prepared;
            }
            $base = DB::table('purchasing_material_requests')->where('contract_id', $member['contract']->id)->where('company_id', $member['companyId']);
            $now = now();
            DB::table('purchasing_material_requests')->insert($prepared['row'] + [
                'id' => $requestId, 'project_id' => $member['contract']->projectId, 'contract_id' => $member['contract']->id, 'company_id' => $member['companyId'],
                'request_number' => (int) (clone $base)->max('request_number') + 1, 'round' => 1, 'payload_sha256' => $hash,
                'submission_sequence' => (int) (clone $base)->max('submission_sequence') + 1,
                'requested_by_customer_account_id' => $member['accountId'],
                'saved_on_phone_at' => MaterialRequestInput::phoneTime($input['savedOnPhoneAt'] ?? null),
                'submitted_at' => $now, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->storeLines($requestId, $prepared['lines']);
            $this->history->record($member['companyId'], 'material-request', $requestId, 'sent',
                ['round' => 1, 'overNeed' => $prepared['row']['over_need'], 'to' => $prepared['row']['status']], $member['accountId']);

            return ['status' => 'created', 'result' => ['requestId' => $requestId] + $this->present($member)];
        });
    }

    /**
     * The writer changes a request that was sent back and sends it again.
     *
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function resend(User $user, string $contractId, string $requestId, array $input, int $version): array
    {
        $values = MaterialRequestInput::read($input);

        return $this->change($user, $contractId, $requestId, $version, function (array $member, stdClass $row) use ($values): array {
            if ($row->requested_by_customer_account_id !== $member['accountId'] || $row->status !== 'sent-back' || ! $this->holds($member, self::WRITERS)) {
                return ['status' => 'denied'];
            }
            if ($values === null) {
                return ['status' => 'invalid'];
            }
            $prepared = $this->prepare($member, $values, false);
            if (isset($prepared['status'])) {
                return $prepared;
            }
            $sequence = (int) DB::table('purchasing_material_requests')->where('contract_id', $row->contract_id)->where('company_id', $row->company_id)->max('submission_sequence') + 1;
            $round = (int) $row->round + 1;
            DB::table('purchasing_material_request_lines')->where('request_id', $row->id)->delete();
            $this->storeLines((string) $row->id, $prepared['lines']);

            return ['update' => $prepared['row'] + [
                'round' => $round, 'submission_sequence' => $sequence, 'submitted_at' => now(), 'saved_on_phone_at' => null,
                'decided_by_customer_account_id' => null, 'decided_at' => null, 'decision_note' => null,
            ], 'action' => 'sent', 'details' => ['round' => $round, 'overNeed' => $prepared['row']['over_need'], 'to' => $prepared['row']['status']]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function decide(User $user, string $contractId, string $requestId, string $decision, mixed $note, int $version): array
    {
        $note = PurchasingText::clean($note, 1000, $decision === 'send-back', true);

        return $this->change($user, $contractId, $requestId, $version, function (array $member, stdClass $row) use ($decision, $note): array {
            $job = $this->approverJob((string) $row->status);
            if ($job === null || ! in_array($job, $member['jobs'], true)) {
                return ['status' => 'denied'];
            }
            if ($row->requested_by_customer_account_id === $member['accountId']) {
                return ['status' => 'own-request'];
            }
            if ($note === false) {
                return ['status' => 'invalid'];
            }
            $decided = ['decided_by_customer_account_id' => $member['accountId'], 'decided_at' => now(), 'decision_note' => $note];
            if ($decision === 'send-back') {
                return ['update' => ['status' => 'sent-back'] + $decided, 'action' => 'sent-back', 'details' => ['round' => (int) $row->round, 'note' => $note]];
            }
            // The library link or an earlier request may have changed since this one was sent: work it out again.
            $checked = $this->checked($member['contract'], $row, $this->lines([$row->id])[$row->id] ?? []);
            if ($checked['over'] && $job === PurchasingAccess::MANAGER) {
                return ['update' => ['status' => 'waiting-director', 'over_need' => true], 'action' => 'moved-to-director', 'details' => [], 'answer' => 'needs-director'];
            }
            foreach ($checked['lines'] as $line) {
                DB::table('purchasing_material_request_lines')->where('id', $line['id'])->update(['need' => $line['need'], 'asked_before' => $line['askedBefore']]);
            }

            return ['update' => ['status' => 'approved', 'over_need' => $checked['over']] + $decided, 'action' => 'approved',
                'details' => ['round' => (int) $row->round, 'as' => $job, 'overNeed' => $checked['over'], 'note' => $note]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function cancel(User $user, string $contractId, string $requestId, mixed $note, int $version): array
    {
        return $this->change($user, $contractId, $requestId, $version, function (array $member, stdClass $row) use ($note): array {
            if (! $this->canCancel($member, $row)) {
                return ['status' => 'denied'];
            }
            // Suppliers are waiting for an answer: the Buyer closes that first.
            if ($this->buying([(string) $row->id]) !== []) {
                return ['status' => 'has-price-request'];
            }
            $note = PurchasingText::clean($note, 1000, $row->status === 'approved', true);
            if ($note === false) {
                return ['status' => 'invalid'];
            }

            return ['update' => ['status' => 'cancelled'], 'action' => 'cancelled', 'details' => ['note' => $note, 'was' => (string) $row->status]];
        });
    }

    /**
     * One version-checked change of one request, under the contract lock.
     *
     * @param  callable(Member,stdClass):array<string,mixed>  $work
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function change(User $user, string $contractId, string $requestId, int $version, callable $work): array
    {
        return DB::transaction(function () use ($user, $contractId, $requestId, $version, $work): array {
            $member = $this->access->contract($user, $contractId, true);
            if ($member === null) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('purchasing_material_requests')->where('id', $requestId)->where('contract_id', $member['contract']->id)
                ->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $outcome = $work($member, $row);
            if (isset($outcome['status'])) {
                return $outcome;
            }
            DB::table('purchasing_material_requests')->where('id', $requestId)->update($outcome['update'] + ['record_version' => $version + 1, 'updated_at' => now()]);
            $this->history->record($member['companyId'], 'material-request', $requestId, $outcome['action'], $outcome['details'], $member['accountId']);
            if (isset($outcome['answer'])) {
                return ['status' => $outcome['answer']];
            }

            return ['status' => 'ready', 'result' => $this->present($member)];
        });
    }

    /**
     * @param  Member  $member
     * @param  array{workItemId:string,neededBy:string,place:string,note:?string,overNeedReason:?string,lines:list<array{material:string,detail:?string,unit:string,quantity:string}>}  $values
     * @return array<string,mixed>
     */
    private function prepare(array $member, array $values, bool $savedOnPhone): array
    {
        $contract = $member['contract'];
        $line = $this->boqLine($contract, $values['workItemId']);
        // A date already past is refused online; a request that waited on a phone keeps the date it was given.
        if ($line === null || (! $savedOnPhone && $values['neededBy'] < $this->today($contract))) {
            return ['status' => 'invalid'];
        }
        $code = (string) $line->item_code;
        $needs = $this->needs->needs($this->needs->links($contract, $code)[$code] ?? null, $line->contracted_quantity === null ? null : (string) $line->contracted_quantity);
        $checked = $this->needs->check($values['lines'], $needs, $this->needs->askedBefore($contract, $code)[$code] ?? []);
        if ($checked['over'] && $values['overNeedReason'] === null && ! $savedOnPhone) {
            return ['status' => 'reason-required'];
        }
        $toDirector = $checked['over'] || in_array(PurchasingAccess::MANAGER, $member['jobs'], true);

        return ['row' => [
            'contract_work_item_id' => $line->id, 'item_code' => $code, 'needed_by' => $values['neededBy'], 'place' => $values['place'], 'note' => $values['note'],
            'over_need_reason' => $checked['over'] ? $values['overNeedReason'] : null, 'over_need' => $checked['over'],
            'status' => $toDirector ? 'waiting-director' : 'waiting-manager',
        ], 'lines' => $checked['lines']];
    }

    /** @param  list<array<string,mixed>>  $lines */
    private function storeLines(string $requestId, array $lines): void
    {
        foreach ($lines as $position => $line) {
            DB::table('purchasing_material_request_lines')->insert([
                'id' => (string) Str::uuid(), 'request_id' => $requestId, 'position' => $position + 1, 'material' => $line['material'], 'detail' => $line['detail'],
                'unit' => $line['unit'], 'quantity' => $line['quantity'], 'need' => $line['need'], 'asked_before' => $line['askedBefore'],
            ]);
        }
    }

    private function boqLine(SiteContractSnapshot $contract, string $workItemId): ?stdClass
    {
        return DB::table('contract_work_items')->where('id', $workItemId)->where('contract_id', $contract->id)
            ->where('contract_business_version', $contract->businessVersion)->first(['id', 'item_code', 'unit', 'contracted_quantity']);
    }

    /**
     * @param  list<array<string,mixed>>  $lines
     * @return array{over:bool,lines:list<array<string,mixed>>}
     */
    private function checked(SiteContractSnapshot $contract, stdClass $row, array $lines): array
    {
        $code = (string) $row->item_code;
        $signed = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->businessVersion)
            ->where('item_code', $code)->value('contracted_quantity');
        $needs = $this->needs->needs($this->needs->links($contract, $code)[$code] ?? null, $signed === null ? null : (string) $signed);

        return $this->checkedAgainst($contract, $row, $lines, $needs);
    }

    /**
     * @param  list<array<string,mixed>>  $lines
     * @param  array<string,array{name:string,unit:string,need:string}>|null  $needs
     * @return array{over:bool,lines:list<array<string,mixed>>}
     */
    private function checkedAgainst(SiteContractSnapshot $contract, stdClass $row, array $lines, ?array $needs): array
    {
        $code = (string) $row->item_code;

        return $this->needs->check($lines, $needs, $this->needs->askedBefore($contract, $code, (int) $row->submission_sequence)[$code] ?? []);
    }

    private function approverJob(string $status): ?string
    {
        return match ($status) {
            'waiting-manager' => PurchasingAccess::MANAGER,
            'waiting-director' => PurchasingAccess::DIRECTOR,
            default => null,
        };
    }

    /** @param  Member  $member */
    private function canCancel(array $member, stdClass $row): bool
    {
        $mine = $row->requested_by_customer_account_id === $member['accountId'];

        return ($mine && in_array($row->status, ['waiting-manager', 'waiting-director', 'sent-back'], true))
            || ($row->status === 'approved' && $this->holds($member, [PurchasingAccess::MANAGER, PurchasingAccess::DIRECTOR]));
    }

    /**
     * @param  Member  $member
     * @param  list<string>  $jobs
     */
    private function holds(array $member, array $jobs): bool
    {
        return array_intersect($jobs, $member['jobs']) !== [];
    }

    private function today(SiteContractSnapshot $contract): string
    {
        return now($this->timeZone($contract))->toDateString();
    }

    private function timeZone(SiteContractSnapshot $contract): string
    {
        return (string) (DB::table('projects')->where('id', $contract->projectId)->value('timezone') ?: 'Africa/Cairo');
    }

    /**
     * @param  list<mixed>  $requestIds
     * @return array<string,list<array{id:string,material:string,detail:?string,unit:string,quantity:string,need:?string,askedBefore:string}>>
     */
    private function lines(array $requestIds): array
    {
        $found = [];
        foreach ($requestIds === [] ? [] : DB::table('purchasing_material_request_lines')->whereIn('request_id', $requestIds)->orderBy('position')->get() as $line) {
            $found[(string) $line->request_id][] = [
                'id' => (string) $line->id, 'material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit,
                'quantity' => (string) $line->quantity, 'need' => $line->need === null ? null : (string) $line->need, 'askedBefore' => (string) $line->asked_before,
            ];
        }

        return $found;
    }

    /**
     * How far buying is (specs 364 and 382). Site people read this: a date, never a supplier or a price.
     *
     * @param  list<mixed>  $requestIds
     * @return array<string,array<string,array{state:string,arrivesBy:?string}>> request id => line id => state
     */
    private function buying(array $requestIds): array
    {
        $found = [];
        $rows = $requestIds === [] ? [] : DB::table('purchasing_price_requests as request')->join('purchasing_price_request_lines as line', 'line.price_request_id', '=', 'request.id')
            ->leftJoin('purchasing_price_asks as ask', 'ask.id', '=', 'request.chosen_ask_id')
            ->leftJoin('purchasing_orders as order', static fn ($join) => $join->on('order.price_request_id', '=', 'request.id')->whereNotNull('order.sent_version')->whereIn('order.status', PurchaseOrders::LIVE))
            ->leftJoin('purchasing_order_versions as version', static fn ($join) => $join->on('version.order_id', '=', 'order.id')->on('version.version', '=', 'order.sent_version'))
            ->whereIn('request.material_request_id', $requestIds)
            ->whereIn('request.status', PriceRequestStore::LIVE)->get(['request.material_request_id', 'request.status', 'line.material_request_line_id', 'ask.arrives_by', 'version.deliver_by']);
        foreach ($rows as $row) {
            $chosen = $row->status === 'chosen';
            $day = $row->deliver_by ?? ($chosen ? $row->arrives_by : null);
            $found[(string) $row->material_request_id][(string) $row->material_request_line_id] = [
                'state' => $row->deliver_by !== null ? 'ordered' : ($chosen ? 'chosen' : 'asking'), 'arrivesBy' => $day === null ? null : substr((string) $day, 0, 10),
            ];
        }

        return $found;
    }

    /**
     * @param  Member  $member
     * @return array<string,mixed>
     */
    private function present(array $member): array
    {
        $contract = $member['contract'];
        $canLink = $this->holds($member, self::LINKERS);
        $links = $this->needs->links($contract);
        $asked = $this->needs->askedBefore($contract);
        $approvals = $this->submittals->forContract($contract->id);
        $boq = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->businessVersion)
            ->orderBy('item_code')->get(['id', 'item_code', 'description', 'unit', 'contracted_quantity']);
        $byCode = [];
        $workItems = $boq->map(function (stdClass $line) use ($links, $asked, $approvals, &$byCode): array {
            $code = (string) $line->item_code;
            $signed = $line->contracted_quantity === null ? null : (string) $line->contracted_quantity;
            $needs = $this->needs->needs($links[$code] ?? null, $signed);
            $byCode[$code] = ['description' => (string) $line->description, 'needs' => $needs];

            return [
                'id' => (string) $line->id, 'code' => $code, 'description' => (string) $line->description, 'unit' => $line->unit === null ? null : (string) $line->unit,
                'signedQuantity' => $signed,
                'link' => isset($links[$code]) ? array_intersect_key($links[$code], array_flip(['itemId', 'code', 'nameEn', 'nameAr', 'unit'])) : null,
                'materials' => $needs === null ? null : array_values(array_map(static fn (string $key, array $need): array => $need + [
                    'askedBefore' => $asked[$code][$key]['quantity'] ?? '0.000',
                ], array_keys($needs), $needs)),
                'askedBefore' => array_values($asked[$code] ?? []),
                'consultantApproval' => $approvals[mb_strtolower(trim($code))] ?? 'none',
            ];
        })->values()->all();

        $rows = DB::table('purchasing_material_requests')->where('contract_id', $contract->id)->where('company_id', $member['companyId'])
            ->orderByRaw("case when status like 'waiting-%' then 0 when status = 'sent-back' then 1 else 2 end")->orderByDesc('request_number')->limit(500)->get();
        $ids = $rows->pluck('id')->all();
        $lines = $this->lines($ids);
        $events = $ids === [] ? new Collection : DB::table('purchasing_events')->where('subject_type', 'material-request')->whereIn('subject_id', $ids)
            ->orderBy('sequence')->get()->groupBy('subject_id');
        $buying = $this->buying($ids);
        $holders = [
            'waiting-manager' => $this->access->holders($contract, PurchasingAccess::MANAGER),
            'waiting-director' => $this->access->holders($contract, PurchasingAccess::DIRECTOR),
        ];
        $names = $this->access->names(array_values(array_filter([
            ...$rows->pluck('requested_by_customer_account_id')->all(), ...$rows->pluck('decided_by_customer_account_id')->all(),
            ...$events->flatten()->pluck('by_customer_account_id')->all(),
        ])));

        return [
            'canAsk' => $this->holds($member, self::WRITERS),
            'canLink' => $canLink,
            'canOpenPurchasing' => $this->holds($member, [PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER]),
            'today' => $this->today($contract),
            'timeZone' => $this->timeZone($contract),
            'workItems' => $workItems,
            'requests' => $rows->map(function (stdClass $row) use ($member, $contract, $lines, $events, $holders, $names, $byCode, $approvals, $buying): array {
                $mine = $row->requested_by_customer_account_id === $member['accountId'];
                $job = $this->approverJob((string) $row->status);
                $own = $lines[$row->id] ?? [];
                // While it waits, show today's numbers; once decided, the numbers the decision was made on.
                $needs = $byCode[$row->item_code]['needs'] ?? null;
                $checked = $job === null ? null : $this->checkedAgainst($contract, $row, $own, $needs);
                $approvers = $job === null ? [] : array_values(array_diff_key($holders[$row->status], [$row->requested_by_customer_account_id => true]));

                return [
                    'id' => (string) $row->id, 'number' => (int) $row->request_number, 'round' => (int) $row->round, 'status' => (string) $row->status,
                    'workItemId' => (string) $row->contract_work_item_id, 'itemCode' => (string) $row->item_code,
                    'itemDescription' => $byCode[$row->item_code]['description'] ?? null,
                    'neededBy' => substr((string) $row->needed_by, 0, 10), 'place' => (string) $row->place, 'note' => $row->note,
                    'overNeed' => $checked === null ? (bool) $row->over_need : $checked['over'], 'overNeedReason' => $row->over_need_reason,
                    'lines' => array_map(static fn (array $line): array => [
                        'material' => $line['material'], 'detail' => $line['detail'], 'unit' => $line['unit'], 'quantity' => $line['quantity'],
                        'need' => $line['need'], 'askedBefore' => $line['askedBefore'],
                        'listed' => array_key_exists('listed', $line) ? $line['listed'] : ($needs === null ? null : isset($needs[MaterialNeeds::key($line['material'], $line['unit'])])),
                        'buying' => $buying[$row->id][$line['id'] ?? ''] ?? null,
                    ], $checked['lines'] ?? $own),
                    'consultantApproval' => $approvals[mb_strtolower(trim((string) $row->item_code))] ?? 'none',
                    'requestedBy' => $names[$row->requested_by_customer_account_id] ?? '',
                    'submittedAt' => $this->iso($row->submitted_at), 'savedOnPhoneAt' => $this->iso($row->saved_on_phone_at),
                    'decidedBy' => $names[$row->decided_by_customer_account_id ?? ''] ?? null, 'decidedAt' => $this->iso($row->decided_at), 'decisionNote' => $row->decision_note,
                    'approverJob' => $job, 'approvers' => $approvers,
                    'isMine' => $mine,
                    'canDecide' => $job !== null && ! $mine && in_array($job, $member['jobs'], true),
                    'canResend' => $mine && $row->status === 'sent-back' && $this->holds($member, self::WRITERS),
                    'canCancel' => ! isset($buying[$row->id]) && $this->canCancel($member, $row),
                    'recordVersion' => (int) $row->record_version,
                    'history' => ($events[$row->id] ?? new Collection)->map(function (stdClass $event) use ($names): array {
                        $details = json_decode((string) $event->details, true);

                        return ['action' => (string) $event->action, 'by' => $names[$event->by_customer_account_id] ?? '', 'at' => $this->iso($event->occurred_at),
                            'note' => is_string($details['note'] ?? null) ? $details['note'] : null];
                    })->values()->all(),
                ];
            })->values()->all(),
        ];
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->toISOString();
    }
}
