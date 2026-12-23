<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 358 part 3: after the envelopes are opened, each bid's priced BOQ is read from its sealed financial envelope and
 * the totals are worked out from the tender's own sheet (the rate wins over any amount typed in the file). Committee
 * members see the totals; the committee chair and the owner procurement manager also see every line (owner decision
 * 17 Dec). Every read of a sealed envelope is logged in tender_price_access_audits, as a download is today.
 */
final readonly class TenderBoqComparison
{
    private const COMMITTEE_ROLES = ['owner-tender-committee-chair', 'owner-tender-committee-member'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderFinancialEnvelopeCipher $cipher,
    ) {}

    /**
     * Owner request 19 Dec 2026: the contract's bill of quantities starts from the awarded bid. Returns the issued
     * sections and that bid's rates by line id, or null when the tender was not priced in the BOQ sheet or the sealed
     * envelope cannot be read. The caller has already checked who may act.
     *
     * @return array{sections:list<array<string,mixed>>,rates:array<string,string>}|null
     */
    public function awardedBidLines(string $tenderId, string $sealedBidId): ?array
    {
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id']);
        $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
        $boqFile = DB::table('tender_package_file_versions')->where('tender_package_id', $tenderId)->where('kind', 'boq')->value('file_version_id');
        if ($package === null || $session === null || $boqFile === null) {
            return null;
        }
        $sheet = DB::table('tender_boq_sheets')->where('issued_file_version_id', $boqFile)
            ->where('project_id', $package->project_id)->whereNotNull('issued_sections')->first();
        $issued = $sheet === null ? null : json_decode((string) $sheet->issued_sections, true);
        $row = DB::table('tender_opening_session_bids')->where('session_id', $session->id)->where('sealed_bid_id', $sealedBidId)
            ->first(['financial_envelope_id', 'content_sha256']);
        if (! is_array($issued) || $row === null) {
            return null;
        }
        $envelope = DB::table('tender_bid_draft_financial_envelopes')->where('id', $row->financial_envelope_id)->first();
        if ($envelope === null) {
            return null;
        }
        try {
            $bytes = $this->cipher->open(
                (string) $envelope->ciphertext, (string) $envelope->nonce, (string) $envelope->authentication_tag,
                (string) $envelope->tender_package_id, (string) $envelope->project_id, (string) $envelope->company_id,
                (string) $envelope->draft_id, (string) $envelope->registration_id,
            );
        } catch (Throwable) {
            return null;
        }
        if (! hash_equals((string) $row->content_sha256, hash('sha256', $bytes))) {
            return null;
        }
        $ids = [];
        foreach ($issued as $section) {
            foreach ($section['lines'] ?? [] as $line) {
                $ids[] = (string) $line['id'];
            }
        }
        $read = BoqPricedWorkbook::read($bytes, $ids);
        if ($read === null) {
            return null;
        }
        $rates = [];
        foreach ($read['lines'] as $id => $found) {
            if (($found['rate'] ?? null) !== null) {
                $rates[(string) $id] = (string) $found['rate'];
            }
        }

        return ['sections' => $issued, 'rates' => $rates];
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first();
        if ($actor === null || $package === null || $package->owner_company_id !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        ['role' => $role, 'full' => $full] = $this->viewer($actor, $package);
        if ($role === null) {
            return ['status' => 'inaccessible'];
        }

        $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
        if ($session === null) {
            return ['status' => 'not-opened'];
        }
        $boqFile = DB::table('tender_package_file_versions')->where('tender_package_id', $tenderId)->where('kind', 'boq')->value('file_version_id');
        $sheet = $boqFile === null ? null : DB::table('tender_boq_sheets')->where('issued_file_version_id', $boqFile)
            ->where('project_id', $package->project_id)->whereNotNull('issued_sections')->first();
        $issued = $sheet === null ? null : json_decode((string) $sheet->issued_sections, true);
        if ($sheet === null || ! is_array($issued)) {
            return ['status' => 'no-sheet'];
        }
        $lineIds = [];
        $lines = [];
        foreach ($issued as $section) {
            foreach ($section['lines'] ?? [] as $line) {
                $lineIds[] = (string) $line['id'];
                $lines[(string) $line['id']] = $line;
            }
        }

        $bids = [];
        $now = CarbonImmutable::now('UTC');
        foreach (DB::table('tender_opening_session_bids as b')->join('companies', 'companies.id', '=', 'b.company_id')
            ->where('b.session_id', $session->id)->orderBy('b.server_received_at')
            ->get(['b.sealed_bid_id', 'b.financial_envelope_id', 'b.content_sha256', 'companies.label']) as $row) {
            $bids[] = $this->bid($row, $issued, $lines, $lineIds, $full, $session->id, $actor->id, $role, $now);
        }

        if ($full) {
            $bids = self::withEmptyLineFigures($bids, $issued);
        }

        return ['status' => 'ok', 'data' => [
            'currency' => (string) $sheet->currency,
            'viewer' => ['lineByLine' => $full],
            'sheet' => $full ? ['title' => (string) $sheet->title, 'sections' => $issued] : null,
            'bids' => $bids,
        ]];
    }

    /**
     * Spec 361 follow-up (owner 19 Dec 2026): what a bid's empty lines could cost. Each empty quantity line is priced at
     * the average rate the other priced bids gave for that line; rate-only lines and lines nobody else priced are only
     * counted. Also how many empty lines each bid has in each category, so a low category total is not mistaken for a
     * cheap one. Line-by-line viewers only.
     *
     * @param  list<array<string,mixed>>  $bids
     * @param  list<array<string,mixed>>  $issued
     * @return list<array<string,mixed>>
     */
    public static function withEmptyLineFigures(array $bids, array $issued): array
    {
        foreach ($bids as $index => $bid) {
            if (($bid['status'] ?? null) !== 'priced') {
                continue;
            }
            $empty = 0;
            $notAdded = 0;
            $added = '0.00';
            $emptyBySection = [];
            foreach ($issued as $section) {
                foreach ($section['lines'] ?? [] as $line) {
                    $id = (string) $line['id'];
                    if (($line['kind'] ?? 'item') === 'provisional' || (((array) $bid['lines'])[$id]['rate'] ?? null) !== null) {
                        continue;
                    }
                    $empty++;
                    $sectionId = (string) ($section['id'] ?? '');
                    $emptyBySection[$sectionId] = ($emptyBySection[$sectionId] ?? 0) + 1;
                    $others = [];
                    foreach ($bids as $otherIndex => $other) {
                        $rate = $otherIndex !== $index && ($other['status'] ?? null) === 'priced' ? (((array) $other['lines'])[$id]['rate'] ?? null) : null;
                        if ($rate !== null) {
                            $others[] = (string) $rate;
                        }
                    }
                    if (($line['kind'] ?? 'item') !== 'item' || $line['quantity'] === null || $others === []) {
                        $notAdded++;

                        continue;
                    }
                    $average = bcdiv(array_reduce($others, static fn (string $sum, string $rate): string => bcadd($sum, $rate, 6), '0'), (string) count($others), 6);
                    $added = bcadd($added, bcadd(bcmul((string) $line['quantity'], $average, 6), '0.005', 2), 2);
                }
            }
            $bids[$index] += [
                'emptyLines' => $empty,
                'notAddedLines' => $notAdded,
                'adjustedTotal' => bcadd((string) $bid['total'], $added, 2),
                'emptyBySection' => (object) $emptyBySection,
            ];
        }

        return $bids;
    }

    /**
     * The role of a viewer of the AI price review (spec 361): chair, procurement manager or CEO, or null. Opens no
     * envelope. Committee members see every line of the comparison (owner 19 Dec 2026) and the AI review only if their company turned it on.
     */
    public function lineByLineRole(object $actor, object $package): ?string
    {
        $viewer = $this->viewer($actor, $package);

        return $viewer['review'] ? $viewer['role'] : null;
    }

    /** @return array{role:?string,full:bool,review:bool} */
    private function viewer(object $actor, object $package): array
    {
        if ($package->owner_company_id !== $actor->company_id) {
            return ['role' => null, 'full' => false, 'review' => false];
        }
        $tenderId = (string) $package->id;
        $scope = ScopedGrantScope::tender((string) $package->project_id, $tenderId);
        $roleFor = fn (string $permission, array $roles): ?string => $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, $permission, $scope, AppointmentRequirement::None, now(), $roles, phase: 'Tender', recordState: (string) $package->state,
        ))[0] ?? null;
        $config = DB::table('tender_opening_configurations')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->first();
        $isMember = $config !== null && DB::table('tender_opening_committee_members')
            ->where('opening_configuration_id', $config->id)->where('customer_account_id', $actor->id)->exists();
        $committeeRole = $isMember ? $roleFor('tender.opening.attend', self::COMMITTEE_ROLES) : null;
        $procurementRole = $roleFor('tender.opening.configure', ['owner-procurement-manager']);
        // Spec 361 (owner decision 18 Dec 2026): the owner CEO, who awards, also sees every line.
        $ceoRole = $roleFor('tender.award.approve', ['owner-ceo']);
        $isChair = $committeeRole !== null && $config !== null && $config->chair_customer_account_id === $actor->id;

        // The owner company may let every committee member use the AI review (Role access switch, 19 Dec 2026).
        $membersReview = $committeeRole !== null && (bool) DB::table('companies')->where('id', $actor->company_id)->value('committee_members_ai_review');

        return [
            'role' => $committeeRole ?? $procurementRole ?? $ceoRole,
            // Owner decision 19 Dec 2026: every committee member sees the lines too.
            'full' => ($committeeRole ?? $procurementRole ?? $ceoRole) !== null,
            'review' => $isChair || $membersReview || $procurementRole !== null || $ceoRole !== null,
        ];
    }

    /**
     * @param  list<array<string,mixed>>  $issued
     * @param  array<string,array<string,mixed>>  $lines
     * @param  list<string>  $lineIds
     * @return array<string,mixed>
     */
    private function bid(object $row, array $issued, array $lines, array $lineIds, bool $full, string $sessionId, string $actorId, string $role, CarbonImmutable $now): array
    {
        $base = ['bidId' => (string) $row->sealed_bid_id, 'companyLabel' => (string) $row->label];
        $envelope = DB::table('tender_bid_draft_financial_envelopes')->where('id', $row->financial_envelope_id)->first();
        if ($envelope === null) {
            return $base + ['status' => 'unreadable'];
        }
        try {
            $bytes = $this->cipher->open(
                (string) $envelope->ciphertext, (string) $envelope->nonce, (string) $envelope->authentication_tag,
                (string) $envelope->tender_package_id, (string) $envelope->project_id, (string) $envelope->company_id,
                (string) $envelope->draft_id, (string) $envelope->registration_id,
            );
        } catch (Throwable) {
            return $base + ['status' => 'unreadable'];
        }
        if (! hash_equals((string) $row->content_sha256, hash('sha256', $bytes))) {
            return $base + ['status' => 'unreadable'];
        }
        DB::table('tender_price_access_audits')->insert([
            'id' => (string) Str::uuid(), 'session_id' => $sessionId, 'sealed_bid_id' => $row->sealed_bid_id, 'customer_account_id' => $actorId,
            'role_reference' => $role, 'byte_count' => strlen($bytes), 'accessed_at' => $now, 'created_at' => $now,
        ]);
        $read = BoqPricedWorkbook::read($bytes, $lineIds);
        if ($read === null) {
            return $base + ['status' => 'not-from-sheet'];
        }

        $rates = [];
        $flags = [];
        foreach ($lines as $id => $line) {
            $found = $read['lines'][$id] ?? null;
            if ($found === null) {
                if ($line['kind'] !== 'provisional') {
                    $flags[] = ['lineId' => $id, 'kind' => 'line-missing'];
                }

                continue;
            }
            if ($line['kind'] === 'provisional') {
                continue;
            }
            if ($found['unreadable']) {
                $flags[] = ['lineId' => $id, 'kind' => 'rate-unreadable'];
            }
            if ($found['rate'] !== null) {
                $rates[$id] = $found['rate'];
            }
            if ($line['kind'] === 'item' && $line['quantity'] !== null) {
                if ($found['quantity'] !== null && bccomp($found['quantity'], (string) $line['quantity'], 3) !== 0) {
                    $flags[] = ['lineId' => $id, 'kind' => 'quantity-changed', 'value' => $found['quantity']];
                }
                if ($found['rate'] !== null && $found['amount'] !== null) {
                    $worked = bcadd(bcmul((string) $line['quantity'], $found['rate'], 6), '0.005', 2);
                    if (bccomp($worked, $found['amount'], 2) !== 0) {
                        $flags[] = ['lineId' => $id, 'kind' => 'amount-differs', 'value' => $found['amount']];
                    }
                }
            }
        }
        $priced = TenderBoqPricing::priceSections($issued, $rates);
        foreach ($priced['missing'] as $id) {
            $flags[] = ['lineId' => $id, 'kind' => 'rate-missing'];
        }

        $result = $base + [
            'status' => 'priced',
            'total' => $priced['total'],
            'totalMinor' => (int) bcmul($priced['total'], '100', 0),
            'flagCount' => count($flags),
        ];
        if ($full) {
            $amounts = [];
            $subtotals = [];
            foreach ($priced['sections'] as $section) {
                $subtotals[$section['id']] = $section['subtotal'];
                foreach ($section['lines'] as $line) {
                    $amounts[$line['id']] = ['rate' => $line['rate'], 'amount' => $line['amount']];
                }
            }
            $result += ['lines' => (object) $amounts, 'sections' => (object) $subtotals, 'flags' => $flags, 'unknownRows' => $read['unknownRows']];
        }

        return $result;
    }
}
