<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\Assistant\AskYourProject;
use Tests\TestCase;

/** Spec 353 (UI refresh 11 Dec 2026): the AI's record markers become numbered links, and only for records it was given. */
final class AskYourProjectCitationsTest extends TestCase
{
    /** @return array<string,array<string,mixed>> */
    private function index(): array
    {
        $record = static fn (string $kind, string $id): array => ['kind' => $kind, 'id' => $id, 'contractId' => 'c', 'label' => $kind.' '.$id, 'open' => true];

        return ['IR-5' => $record('inspection', 'a'), 'NCR-1' => $record('ncr', 'b'), 'MTG-1' => $record('meeting', 'c')];
    }

    public function test_markers_are_numbered_in_order_and_match_the_sources(): void
    {
        [$answer, $sources] = AskYourProject::cite(
            'IR-5 waits for a result [IR-5]. The east NCR is closed [NCR-1] [MTG-1]. Again IR-5 [IR-5].',
            ['MTG-1'],
            $this->index(),
        );

        $this->assertSame('IR-5 waits for a result [1]. The east NCR is closed [2][3]. Again IR-5 [1].', $answer);
        $this->assertSame(['a', 'b', 'c'], array_column($sources, 'id'));
    }

    public function test_unknown_markers_are_removed_and_listed_sources_still_come_back(): void
    {
        [$answer, $sources] = AskYourProject::cite('Nothing is late [IR-99]. Meeting held [MTG-1].', ['NCR-1', 'made-up'], $this->index());

        $this->assertSame('Nothing is late. Meeting held [1].', $answer);
        $this->assertSame(['c', 'b'], array_column($sources, 'id'));
    }

    public function test_an_answer_without_markers_is_unchanged(): void
    {
        [$answer, $sources] = AskYourProject::cite('One RFI is still unanswered.', ['NCR-1'], $this->index());

        $this->assertSame('One RFI is still unanswered.', $answer);
        $this->assertSame(['b'], array_column($sources, 'id'));
    }
}
