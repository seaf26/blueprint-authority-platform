<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Facades\DB;

/** Whether the consultant has approved the material of a BOQ line, read from the Material Submittal forms (spec 364). */
final readonly class MaterialSubmittalApprovals
{
    private const APPROVED = ['approved', 'approved-with-comments'];

    /** @return array<string,'approved'|'waiting'|'refused'> lower-case BOQ code => best answer so far; a code with no form is absent */
    public function forContract(string $contractId): array
    {
        $rank = ['refused' => 0, 'waiting' => 1, 'approved' => 2];
        $found = [];
        $forms = DB::table('site_forms')->where('contract_id', $contractId)->where('form_type', 'material-submittal')
            ->whereNotNull('submitted_at')->get(['content', 'reply', 'replied_at']);
        foreach ($forms as $form) {
            $content = json_decode((string) $form->content, true);
            $reply = json_decode((string) $form->reply, true);
            $answer = match (true) {
                $form->replied_at === null => 'waiting',
                in_array($reply['decision'] ?? null, self::APPROVED, true) => 'approved',
                default => 'refused',
            };
            foreach (is_array($content['items'] ?? null) ? $content['items'] : [] as $item) {
                $code = is_string($item['boqCode'] ?? null) ? mb_strtolower(trim($item['boqCode'])) : '';
                if ($code !== '' && (! isset($found[$code]) || $rank[$answer] > $rank[$found[$code]])) {
                    $found[$code] = $answer;
                }
            }
        }

        return $found;
    }
}
