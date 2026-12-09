<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Risks\RiskInput;
use PHPUnit\Framework\TestCase;

/** Risk fields, score and bands (spec 344). */
final class RiskInputTest extends TestCase
{
    /** @return array<string,mixed> */
    private function input(array $overrides = []): array
    {
        return $overrides + [
            'title' => '  Groundwater above raft level ', 'description' => 'Dewatering may be needed.', 'category' => 'site-conditions',
            'discipline' => 'Structural', 'likelihood' => 3, 'impact' => 4, 'ownerAccountId' => 'acc-1', 'response' => 'reduce',
            'actions' => '', 'reviewDate' => '2026-12-20', 'status' => 'open',
        ];
    }

    public function test_a_good_risk_is_cleaned(): void
    {
        $values = RiskInput::normalize($this->input(), ['acc-1']);
        $this->assertNotNull($values);
        $this->assertSame('Groundwater above raft level', $values['title']);
        $this->assertNull($values['actions']);
        $this->assertSame('acc-1', $values['owner_customer_account_id']);
        $this->assertSame('2026-12-20', $values['review_date']);
    }

    public function test_bad_values_are_refused(): void
    {
        foreach ([
            ['title' => ' '], ['category' => 'weather'], ['likelihood' => 0], ['impact' => 6], ['impact' => '4'],
            ['ownerAccountId' => 'stranger'], ['reviewDate' => '2026-02-30'], ['status' => 'done'], ['discipline' => 'civil'],
            ['response' => 'ignore'],
        ] as $bad) {
            $this->assertNull(RiskInput::normalize($this->input($bad), ['acc-1']), json_encode($bad));
        }
        $missing = $this->input();
        unset($missing['actions']);
        $this->assertNull(RiskInput::normalize($missing, ['acc-1']));
        $this->assertNull(RiskInput::normalize($this->input() + ['extra' => 1], ['acc-1']));
    }

    public function test_score_bands(): void
    {
        $this->assertSame(12, RiskInput::score(3, 4));
        $this->assertSame('low', RiskInput::band(4));
        $this->assertSame('medium', RiskInput::band(9));
        $this->assertSame('high', RiskInput::band(16));
        $this->assertSame('extreme', RiskInput::band(20));
    }
}
