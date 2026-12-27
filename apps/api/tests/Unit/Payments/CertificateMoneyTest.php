<?php

namespace Tests\Unit\Payments;

use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Payments\Services\CertificateMoney;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Spec 363, section 4. The rates are round examples, not tax rates. */
final class CertificateMoneyTest extends TestCase
{
    private const EGP = 100;

    /** @return iterable<string,array{array<string,mixed>}> */
    public static function sharedCases(): iterable
    {
        $fixture = json_decode((string) file_get_contents(dirname(__DIR__, 5).'/contracts/fixtures/certificate-money.fixture.json'), true, 16, JSON_THROW_ON_ERROR);
        foreach ($fixture['cases'] as $case) {
            yield $case['name'] => [$case];
        }
    }

    /** @param array<string,mixed> $case */
    #[DataProvider('sharedCases')]
    public function test_the_shared_cases(array $case): void
    {
        $rules = self::rulesFrom($case['rules']);
        foreach ($case['to_date'] as $expected) {
            self::assertSame($expected, CertificateMoney::toDate($rules, $case['contract_value_minor'], $case['advance_paid_minor'], $expected['boq'], $expected['variations']));
        }
    }

    public function test_the_example_the_owner_approved_pays_3_080_000(): void
    {
        $rules = self::rules();
        $before = CertificateMoney::toDate($rules, 40_000_000 * self::EGP, 4_000_000 * self::EGP, 12_000_000 * self::EGP, 0);
        $now = CertificateMoney::toDate($rules, 40_000_000 * self::EGP, 4_000_000 * self::EGP, 15_000_000 * self::EGP, 500_000 * self::EGP);

        self::assertSame(10_560_000 * self::EGP, $before['to_pay']);
        self::assertSame(13_640_000 * self::EGP, $now['to_pay']);
        self::assertSame([
            'boq' => 3_000_000 * self::EGP, 'variations' => 500_000 * self::EGP, 'work' => 3_500_000 * self::EGP, 'recovery' => 350_000 * self::EGP,
            'retention' => 350_000 * self::EGP, 'net' => 2_800_000 * self::EGP, 'vat' => 350_000 * self::EGP, 'deductions' => [70_000 * self::EGP], 'to_pay' => 3_080_000 * self::EGP,
        ], CertificateMoney::thisCertificate($now, $before));
        self::assertSame($before, CertificateMoney::thisCertificate($before, null));
    }

    public function test_many_small_certificates_add_up_to_one_large_one(): void
    {
        $rules = self::rules(vat: ['basis_points' => 1000, 'after_recovery' => true, 'after_retention' => true], deductions: [[33, 'work'], [77, 'net']]);
        $contract = 98_765_433;
        $advance = CertificateMoney::advance($rules, $contract)['amount'];
        $previous = null;
        $paid = 0;
        for ($work = 777; $work < $contract; $work += 777_777) {
            $toDate = CertificateMoney::toDate($rules, $contract, $advance, $work, 0);
            $paid += CertificateMoney::thisCertificate($toDate, $previous)['to_pay'];
            $previous = $toDate;
        }
        $last = CertificateMoney::toDate($rules, $contract, $advance, $contract, 0);
        $paid += CertificateMoney::thisCertificate($last, $previous)['to_pay'];
        self::assertSame($last['to_pay'], $paid);
    }

    public function test_the_whole_contract_costs_the_same_whichever_base_is_chosen(): void
    {
        $contract = 40_000_000 * self::EGP;
        $totals = [];
        foreach ([[false, false], [true, false], [false, true], [true, true]] as [$afterRecovery, $afterRetention]) {
            foreach (['work', 'net'] as $base) {
                $rules = self::rules(vat: ['basis_points' => 1000, 'after_recovery' => $afterRecovery, 'after_retention' => $afterRetention], deductions: [[200, $base]]);
                $advance = CertificateMoney::advance($rules, $contract);
                $certificates = CertificateMoney::toDate($rules, $contract, $advance['amount'], $contract, 0);
                self::assertSame($advance['amount'], $certificates['recovery']);
                $release = CertificateMoney::retentionRelease($rules, $certificates['retention']);
                $totals[] = [$advance['vat'] + $certificates['vat'] + $release['vat'], $advance['to_pay'] + $certificates['to_pay'] + $release['to_pay']];
            }
        }
        // The work, plus 10% VAT, less a 2% deduction.
        self::assertSame(array_fill(0, 8, [4_000_000 * self::EGP, 43_200_000 * self::EGP]), $totals);
    }

    public function test_rules_that_take_more_than_the_work_are_recognised(): void
    {
        self::assertFalse(self::rules(deductions: [[8000, 'work']])->takesMoreThanTheWork());
        self::assertTrue(self::rules(deductions: [[7999, 'work'], [2, 'net']])->takesMoreThanTheWork());
    }

    /**
     * @param  array{basis_points:int,after_recovery:bool,after_retention:bool}|null  $vat
     * @param  list<array{int,string}>  $deductions
     */
    private static function rules(?array $vat = ['basis_points' => 1000, 'after_recovery' => false, 'after_retention' => false], array $deductions = [[200, 'work']]): ContractPaymentRules
    {
        return new ContractPaymentRules(1000, 1000, 1000, 500, 5000, $vat, array_map(static fn (array $line): array => ['name_en' => 'Deduction', 'name_ar' => 'خصم', 'basis_points' => $line[0], 'base' => $line[1]], $deductions));
    }

    /** @param array<string,mixed> $rules */
    private static function rulesFrom(array $rules): ContractPaymentRules
    {
        return new ContractPaymentRules(
            $rules['advance_basis_points'], $rules['recovery_basis_points'], $rules['retention_basis_points'], $rules['retention_limit_basis_points'],
            $rules['completion_release_basis_points'], $rules['vat'], $rules['deductions'],
        );
    }
}
