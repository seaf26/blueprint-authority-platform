<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * What every step on a price request shares (spec 364, parts 4 and 5): who may be here at all, one version-checked
 * change at a time under the contract lock, and reading a request's own rows.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class PriceRequestStore
{
    /** Price requests that still hold their materials: these cannot be asked for a second time. */
    public const LIVE = ['asking', 'waiting-director', 'chosen'];

    public function __construct(private PurchasingAccess $access, private PriceRequestBoard $board, private PurchasingHistory $history) {}

    /**
     * A Director or Buyer on this contract. Anyone else, the company's own site people included, learns nothing.
     *
     * @return Member|null
     */
    public function member(User $user, string $contractId, bool $forUpdate = false): ?array
    {
        $member = $this->access->contract($user, $contractId, $forUpdate);

        return $member === null || array_intersect([PurchasingAccess::DIRECTOR, PurchasingAccess::BUYER], $member['jobs']) === [] ? null : $member;
    }

    /**
     * @param  callable(Member,stdClass):array<string,mixed>  $work  answers a status that stops, or the update with its action and details
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function change(User $user, string $contractId, string $priceRequestId, int $version, callable $work): array
    {
        return DB::transaction(function () use ($user, $contractId, $priceRequestId, $version, $work): array {
            $member = $this->member($user, $contractId, true);
            $row = $member === null ? null : DB::table('purchasing_price_requests')->where('id', $priceRequestId)->where('contract_id', $member['contract']->id)
                ->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($member === null || $row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $outcome = $work($member, $row);
            if (isset($outcome['status'])) {
                return $outcome;
            }
            $this->save($member, $row, $outcome['update'], $outcome['action'], $outcome['details']);

            return ['status' => 'ready', 'result' => $this->board->present($member)];
        });
    }

    /**
     * @param  Member  $member
     * @param  array<string,mixed>  $update
     * @param  array<string,mixed>  $details
     */
    public function save(array $member, stdClass $row, array $update, string $action, array $details): void
    {
        DB::table('purchasing_price_requests')->where('id', $row->id)->update($update + ['record_version' => (int) $row->record_version + 1, 'updated_at' => now()]);
        $this->history->record($member['companyId'], 'price-request', (string) $row->id, $action, $details, $member['accountId']);
    }

    public function ask(stdClass $row, string $askId): ?stdClass
    {
        return DB::table('purchasing_price_asks')->where('id', $askId)->where('price_request_id', $row->id)->first();
    }

    /** @return array<string,string> line id => quantity, in order */
    public function quantities(string $priceRequestId): array
    {
        return DB::table('purchasing_price_request_lines')->where('price_request_id', $priceRequestId)->orderBy('position')->pluck('quantity', 'id')
            ->map(static fn (mixed $quantity): string => (string) $quantity)->all();
    }

    /**
     * Totals of the complete offers of one price request.
     *
     * @return array<string,int> ask id => total
     */
    public function totals(string $priceRequestId): array
    {
        $quantities = $this->quantities($priceRequestId);
        $asks = DB::table('purchasing_price_asks')->where('price_request_id', $priceRequestId)->where('state', 'priced')->pluck('delivery_minor', 'id');
        $prices = [];
        foreach (DB::table('purchasing_offer_prices')->whereIn('ask_id', $asks->keys()->all())->get() as $price) {
            $prices[(string) $price->ask_id][(string) $price->line_id] = (int) $price->unit_price_minor;
        }
        $totals = [];
        foreach ($asks as $askId => $delivery) {
            $total = OfferTotals::total($quantities, $prices[$askId] ?? [], (int) $delivery);
            if ($total !== null) {
                $totals[(string) $askId] = $total;
            }
        }

        return $totals;
    }
}
