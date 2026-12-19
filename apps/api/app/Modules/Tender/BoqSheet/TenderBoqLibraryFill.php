<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\CompanyRates\Assistant\SuggestBoqRateItems;
use App\Modules\CompanyRates\CompanyRateLibrary;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

/**
 * "Fill from my library" (owner request 19 Dec): offers, for a bidder's BOQ lines, the direct cost of the matching item
 * in the bidder's own rate library. Nothing is saved here; the estimator reviews, adds markup and applies on the page,
 * and the rates are saved as typed rates are. Access is the same as pricing the sheet.
 */
final readonly class TenderBoqLibraryFill
{
    public function __construct(
        private TenderBoqPricing $pricing,
        private CompanyRateLibrary $library,
        private SuggestBoqRateItems $assistant,
        private CurrentCustomerAuthority $authority,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function matches(User $user, string $tenderId): array
    {
        $context = $this->context($user, $tenderId);
        if (isset($context['status'])) {
            return $context;
        }
        $matcher = new BoqLibraryMatcher($context['items']);
        $matches = [];
        $unmatched = [];
        foreach ($context['lines'] as $line) {
            $found = $matcher->find($line['description'], $line['unit']);
            if ($found === null) {
                $unmatched[] = $line['id'];
            } else {
                $matches[] = self::present($line['id'], $found['item'], $found['confidence']);
            }
        }

        return ['status' => 'ok', 'data' => [
            'matches' => $matches,
            'unmatchedLineIds' => $unmatched,
            'libraryItems' => count($context['items']),
            'assistantAvailable' => $context['items'] !== [] && $this->assistant->availableFor($context['companyId']),
        ]];
    }

    /**
     * AI matching for lines the wording match could not place. Only wording and units are sent to the model.
     *
     * @param  list<string>  $lineIds
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function assist(User $user, string $tenderId, array $lineIds, string $locale): array
    {
        $context = $this->context($user, $tenderId);
        if (isset($context['status'])) {
            return $context;
        }
        $wanted = array_flip($lineIds);
        $sent = [];
        $ids = [];
        foreach ($context['lines'] as $line) {
            if (isset($wanted[$line['id']]) && count($sent) < SuggestBoqRateItems::MAX_LINES) {
                $number = count($sent);
                $ids[$number] = $line['id'];
                $sent[] = [
                    'line' => $number, 'ref' => mb_substr($line['ref'], 0, 40),
                    'description' => mb_substr($line['description'], 0, 600), 'unit' => $line['unit'],
                ];
            }
        }
        $actor = $this->authority->customerAccountFor($user);
        if ($sent === [] || $actor === null) {
            return ['status' => 'invalid'];
        }
        $result = $this->assistant->match(
            ['accountId' => (string) $actor->id, 'companyId' => $context['companyId'], 'items' => $context['items']],
            $sent,
            $locale,
        );
        if ($result['status'] !== 'ready') {
            return ['status' => $result['status'] === 'limit-reached' ? 'assistant-limit' : 'assistant-failed'];
        }
        $items = array_column($context['items'], null, 'id');
        $matches = [];
        foreach ($result['suggestions'] ?? [] as $suggestion) {
            $item = $items[$suggestion['rateItemId']] ?? null;
            if ($item !== null && $suggestion['unitDiffers'] === false) {
                $matches[] = self::present($ids[$suggestion['line']], $item, 'assistant');
            }
        }

        return ['status' => 'ok', 'data' => ['matches' => $matches]];
    }

    /**
     * @return array{companyId:string,items:list<array<string,mixed>>,lines:list<array{id:string,ref:string,description:string,unit:string}>}|array{status:string}
     */
    private function context(User $user, string $tenderId): array
    {
        $sheet = $this->pricing->show($user, $tenderId);
        $actor = $this->authority->customerAccountFor($user);
        if ($sheet['status'] !== 'ok' || $actor === null) {
            return ['status' => $sheet['status'] === 'ok' ? 'inaccessible' : $sheet['status']];
        }
        $read = $this->library->items($user);
        if ($read['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        // An item switched off, or with no cost parts yet, has no price to offer.
        $items = array_values(array_filter(
            $read['result']['items'],
            static fn (array $item): bool => $item['active'] === true && $item['cost']['total'] > 0,
        ));
        $lines = [];
        foreach ($sheet['data']['sheet']['sections'] ?? [] as $section) {
            foreach ($section['lines'] ?? [] as $line) {
                if ($line['kind'] !== 'provisional') {
                    $lines[] = [
                        'id' => (string) $line['id'], 'ref' => (string) $line['ref'],
                        'description' => (string) $line['description'], 'unit' => (string) $line['unit'],
                    ];
                }
            }
        }

        return ['companyId' => (string) $actor->company_id, 'items' => $items, 'lines' => $lines];
    }

    /**
     * @param  array<string,mixed>  $item
     * @return array<string,mixed>
     */
    private static function present(string $lineId, array $item, string $confidence): array
    {
        return [
            'lineId' => $lineId, 'code' => (string) $item['code'], 'description' => (string) $item['description'],
            'unit' => (string) $item['unit'], 'cost' => (float) $item['cost']['total'], 'confidence' => $confidence,
        ];
    }
}
