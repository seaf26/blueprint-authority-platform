<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Services\ReadIssuedTenderDocuments;
use App\Modules\Tender\Services\UploadSealedTenderBidEvidence;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 358 part 2: a bidder prices the tender's BOQ sheet. Rates are a private draft of the bidder's own company
 * (encrypted at rest). "Seal" works out every amount and the total on the server, writes the priced sheet as an Excel
 * file and seals it as the company's financial envelope through the same checks as a file upload. The bidder then
 * submits as today, with that envelope id.
 */
final readonly class TenderBoqPricing
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ReadIssuedTenderDocuments $issuedDocuments,
        private UploadSealedTenderBidEvidence $envelopes,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function show(User $user, string $tenderId): array
    {
        $context = $this->context($user, $tenderId);
        if (is_string($context)) {
            return ['status' => $context];
        }
        $draft = DB::table('tender_bid_boq_price_drafts')->where('tender_package_id', $tenderId)
            ->where('company_id', $context['actor']->company_id)->first();
        $rates = $draft !== null && $draft->sheet_id === $context['sheet']->id ? $this->decrypt((string) $draft->rates_encrypted) : [];

        return ['status' => 'ok', 'data' => $this->present($context, $rates, $draft)];
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function save(User $user, string $tenderId, mixed $input, int $expectedVersion): array
    {
        $context = $this->context($user, $tenderId);
        if (is_string($context)) {
            return ['status' => $context];
        }
        $rates = $this->normalizeRates($input, $context['lines']);
        if ($rates === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($context, $tenderId, $rates, $expectedVersion): array {
            $actor = $context['actor'];
            $draft = DB::table('tender_bid_boq_price_drafts')->where('tender_package_id', $tenderId)
                ->where('company_id', $actor->company_id)->lockForUpdate()->first();
            if ($draft !== null && $draft->sealed_financial_envelope_id !== null) {
                return ['status' => 'sealed'];
            }
            if ((int) ($draft->record_version ?? 0) !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = [
                'sheet_id' => $context['sheet']->id,
                'rates_encrypted' => Crypt::encryptString(json_encode((object) $rates, JSON_THROW_ON_ERROR)),
                'record_version' => $expectedVersion + 1,
                'updated_by_account_id' => $actor->id,
                'updated_at' => $now,
            ];
            if ($draft === null) {
                DB::table('tender_bid_boq_price_drafts')->insert($values + [
                    'id' => (string) Str::uuid(), 'tender_package_id' => $tenderId, 'company_id' => $actor->company_id, 'created_at' => $now,
                ]);
            } else {
                DB::table('tender_bid_boq_price_drafts')->where('id', $draft->id)->update($values);
            }
            $saved = DB::table('tender_bid_boq_price_drafts')->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)->first();

            return ['status' => 'ok', 'data' => $this->present($context, $rates, $saved)];
        });
    }

    /**
     * @param  array<string,string>  $labels
     * @return array{status:string,data?:array<string,mixed>,missing?:list<string>}
     */
    public function seal(User $user, string $tenderId, string $commandId, int $expectedVersion, array $labels): array
    {
        $context = $this->context($user, $tenderId);
        if (is_string($context)) {
            return ['status' => $context];
        }
        $draft = DB::table('tender_bid_boq_price_drafts')->where('tender_package_id', $tenderId)
            ->where('company_id', $context['actor']->company_id)->first();
        if ($draft === null || $draft->sheet_id !== $context['sheet']->id) {
            return ['status' => 'conflict'];
        }
        if ($draft->sealed_financial_envelope_id !== null) {
            return ['status' => 'ok', 'data' => $this->present($context, $this->decrypt((string) $draft->rates_encrypted), $draft)];
        }
        if ((int) $draft->record_version !== $expectedVersion) {
            return ['status' => 'conflict'];
        }
        $rates = $this->decrypt((string) $draft->rates_encrypted);
        $priced = $this->price($context, $rates);
        if ($priced['missing'] !== []) {
            return ['status' => 'incomplete', 'missing' => $priced['missing']];
        }
        $bytes = BoqPricedWorkbook::bytes($priced, $labels);
        $sealed = $this->envelopes->sealFinancialPlaintext($user, $tenderId, $commandId, $bytes);
        if (! in_array($sealed['status'], ['created', 'replayed'], true)) {
            return ['status' => (string) $sealed['status']];
        }
        $envelopeId = (string) $sealed['record']['financial_envelope_id'];
        DB::table('tender_bid_boq_price_drafts')->where('id', $draft->id)->whereNull('sealed_financial_envelope_id')
            ->update(['sealed_financial_envelope_id' => $envelopeId, 'sealed_at' => now(), 'updated_at' => now()]);
        $draft = DB::table('tender_bid_boq_price_drafts')->where('id', $draft->id)->first();

        return ['status' => 'ok', 'data' => $this->present($context, $rates, $draft)];
    }

    /**
     * Works out every amount with exact decimals: amount = quantity × rate, rounded to 2 places; provisional sums are
     * the owner's fixed amount; "rate only" lines are not added to the total.
     *
     * @param  array{sheet:object,sections:list<array<string,mixed>>}  $context
     * @param  array<string,string>  $rates
     * @return array{title:string,currency:string,rtl:bool,sections:list<array<string,mixed>>,total:string,missing:list<string>}
     */
    private function price(array $context, array $rates): array
    {
        ['sections' => $sections, 'total' => $total, 'missing' => $missing] = self::priceSections($context['sections'], $rates);
        $title = (string) $context['sheet']->title;

        return [
            'title' => $title, 'currency' => (string) $context['sheet']->currency,
            'rtl' => preg_match('/\p{Arabic}/u', $title.json_encode(array_column($sections, 'title'), JSON_UNESCAPED_UNICODE)) === 1,
            'sections' => $sections, 'total' => $total, 'missing' => $missing,
        ];
    }

    /**
     * The same sums for any list of issued sections: used when sealing (part 2) and at opening (part 3).
     *
     * @param  list<array<string,mixed>>  $issuedSections
     * @param  array<string,string>  $rates
     * @return array{sections:list<array<string,mixed>>,total:string,missing:list<string>}
     */
    public static function priceSections(array $issuedSections, array $rates): array
    {
        $total = '0.00';
        $missing = [];
        $sections = [];
        foreach ($issuedSections as $section) {
            $subtotal = '0.00';
            $lines = [];
            foreach ($section['lines'] as $line) {
                $rate = $rates[$line['id']] ?? null;
                $amount = null;
                if ($line['kind'] === 'provisional') {
                    $rate = null;
                    $amount = $line['amount'] ?? '0';
                } elseif ($line['kind'] === 'item' && $line['quantity'] !== null) {
                    if ($rate === null) {
                        $missing[] = $line['id'];
                    } else {
                        $amount = self::round2(bcmul((string) $line['quantity'], $rate, 6));
                    }
                }
                if ($amount !== null) {
                    $amount = bcadd($amount, '0', 2);
                    $subtotal = bcadd($subtotal, $amount, 2);
                }
                $lines[] = [
                    'id' => $line['id'], 'ref' => (string) $line['ref'], 'description' => (string) $line['description'],
                    'unit' => (string) $line['unit'], 'quantity' => $line['quantity'], 'kind' => $line['kind'],
                    'rate' => $rate, 'amount' => $amount,
                ];
            }
            $total = bcadd($total, $subtotal, 2);
            $sections[] = ['id' => (string) ($section['id'] ?? ''), 'title' => (string) $section['title'], 'lines' => $lines, 'subtotal' => $subtotal];
        }

        return ['sections' => $sections, 'total' => $total, 'missing' => $missing];
    }

    private static function round2(string $value): string
    {
        return bcadd($value, '0.005', 2);
    }

    /**
     * @param  array<string,array<string,mixed>>  $lines
     * @return array<string,string>|null
     */
    private function normalizeRates(mixed $input, array $lines): ?array
    {
        if (! is_array($input) || count($input) > BoqSheetValues::MAX_LINES) {
            return null;
        }
        $rates = [];
        foreach ($input as $lineId => $value) {
            $line = $lines[(string) $lineId] ?? null;
            if ($line === null || $line['kind'] === 'provisional') {
                return null;
            }
            $rate = BoqSheetValues::decimal($value, 2);
            if ($rate === false) {
                return null;
            }
            if ($rate !== null) {
                $rates[(string) $lineId] = $rate;
            }
        }

        return $rates;
    }

    /**
     * @param  array<string,mixed>  $context
     * @param  array<string,string>  $rates
     * @return array<string,mixed>
     */
    private function present(array $context, array $rates, ?object $draft): array
    {
        $priced = $this->price($context, $rates);

        return [
            'sheet' => [
                'title' => (string) $context['sheet']->title,
                'currency' => (string) $context['sheet']->currency,
                'sections' => $context['sections'],
            ],
            'rates' => (object) $rates,
            'total' => $priced['total'],
            'missingLineIds' => $priced['missing'],
            'recordVersion' => (int) ($draft->record_version ?? 0),
            'sealedFinancialEnvelopeId' => $draft->sealed_financial_envelope_id ?? null,
            'sealedAt' => $draft->sealed_at ?? null,
        ];
    }

    /** @return array<string,string> */
    private function decrypt(string $value): array
    {
        try {
            $rates = json_decode(Crypt::decryptString($value), true, 4, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            return [];
        }

        return is_array($rates) ? array_filter($rates, 'is_string') : [];
    }

    /**
     * The bidder's company, the tender and the BOQ sheet it was published with. Anyone who could not upload a
     * financial envelope for this tender gets "inaccessible"; a tender whose BOQ was not built in the app is "no-sheet".
     *
     * @return array{actor:CustomerAccount,package:object,sheet:object,sections:list<array<string,mixed>>,lines:array<string,array<string,mixed>>}|string
     */
    private function context(User $user, string $tenderId): array|string
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return 'inaccessible';
        }
        $package = DB::table('tender_packages')->where('id', $tenderId)->first();
        if ($package === null || $package->state !== 'published' || $package->owner_company_id === $actor->company_id) {
            return 'inaccessible';
        }
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.bid.submit', ScopedGrantScope::tender((string) $package->project_id, $tenderId), AppointmentRequirement::None,
            now(), ['contractor-estimator'], phase: 'Tender', recordState: 'published',
        ));
        $registered = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
            ->where('company_id', $actor->company_id)->where('state', 'registered')->exists();
        if ($roles === [] || ! $registered || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return 'inaccessible';
        }
        $boqFile = DB::table('tender_package_file_versions')->where('tender_package_id', $tenderId)->where('kind', 'boq')->value('file_version_id');
        $sheet = $boqFile === null ? null : DB::table('tender_boq_sheets')->where('issued_file_version_id', $boqFile)
            ->where('project_id', $package->project_id)->whereNotNull('issued_sections')->first();
        if ($sheet === null) {
            return 'no-sheet';
        }
        $sections = json_decode((string) $sheet->issued_sections, true);
        if (! is_array($sections)) {
            return 'no-sheet';
        }
        $lines = [];
        foreach ($sections as $section) {
            foreach ($section['lines'] ?? [] as $line) {
                $lines[(string) $line['id']] = $line;
            }
        }

        return ['actor' => $actor, 'package' => $package, 'sheet' => $sheet, 'sections' => array_values($sections), 'lines' => $lines];
    }
}
