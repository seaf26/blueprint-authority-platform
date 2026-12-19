<?php

namespace App\Modules\Tender\BoqSheet;

use App\Modules\CompanyRates\Assistant\SuggestBoqRateItems;

/**
 * Finds, for a BOQ line, the item in the company's own rate library that says the same work, by wording and unit only
 * (no AI). Sizes and grades written as numbers must agree. "exact" means the wording is the same; anything looser is
 * "close" and is left for the estimator to tick.
 */
final class BoqLibraryMatcher
{
    private const CLOSE = 0.6;

    /** @var list<string> */
    private const STOP = [
        'توريد', 'تركيب', 'وتركيب', 'عمل', 'اعمال', 'من', 'في', 'علي', 'مع', 'او', 'كل', 'شامل', 'يشمل', 'طبقا',
        'supply', 'supplying', 'install', 'installing', 'installation', 'and', 'of', 'the', 'with', 'for', 'to', 'in', 'on', 'works', 'work',
    ];

    /** @var array<string,list<array{words:list<string>,numbers:list<string>,unit:?string,item:array<string,mixed>}>> */
    private array $index = [];

    /** @param  list<array<string,mixed>>  $items  priced, switched-on library items */
    public function __construct(array $items)
    {
        foreach ($items as $item) {
            $unit = SuggestBoqRateItems::unitKey((string) $item['unit']);
            $texts = array_filter([
                (string) $item['description'],
                (string) ($item['nameAr'] ?? ''),
                (string) ($item['nameEn'] ?? ''),
                (string) ($item['descriptionAr'] ?? ''),
                (string) ($item['descriptionEn'] ?? ''),
                trim(($item['nameAr'] ?? '').' '.($item['descriptionAr'] ?? '')),
                trim(($item['nameEn'] ?? '').' '.($item['descriptionEn'] ?? '')),
            ], static fn (string $text): bool => $text !== '');
            foreach (array_unique($texts) as $text) {
                [$words, $numbers] = self::read($text);
                if ($words === []) {
                    continue;
                }
                $this->index[(string) $unit][] = ['words' => $words, 'numbers' => $numbers, 'unit' => $unit, 'item' => $item];
            }
        }
    }

    /**
     * The one best item, or null when nothing is close enough or two different items are equally close.
     *
     * @return array{item:array<string,mixed>,confidence:'exact'|'close'}|null
     */
    public function find(string $description, string $unit): ?array
    {
        [$words, $numbers] = self::read($description);
        $key = SuggestBoqRateItems::unitKey($unit);
        if ($words === [] || $key === null) {
            return null;
        }
        $best = null;
        $bestScore = 0.0;
        $tied = false;
        foreach ($this->index[$key] ?? [] as $entry) {
            // Different sizes or grades are different work; a size the line never asked for is too.
            if ($entry['numbers'] !== [] && $entry['numbers'] !== $numbers) {
                continue;
            }
            $score = 2 * count(array_intersect($words, $entry['words'])) / (count($words) + count($entry['words']));
            if ($score > $bestScore + 0.0001) {
                [$best, $bestScore, $tied] = [$entry, $score, false];
            } elseif ($best !== null && abs($score - $bestScore) <= 0.0001 && $best['item']['id'] !== $entry['item']['id']) {
                $tied = true;
            }
        }
        if ($best === null || $tied || $bestScore < self::CLOSE) {
            return null;
        }

        return ['item' => $best['item'], 'confidence' => $bestScore > 0.999 && $best['numbers'] === $numbers ? 'exact' : 'close'];
    }

    /**
     * The meaningful words and the numbers of a description, both sorted and without repeats.
     *
     * @return array{0:list<string>,1:list<string>}
     */
    private static function read(string $text): array
    {
        $text = mb_strtolower($text);
        $text = (string) preg_replace('/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u', '', $text);
        $text = strtr($text, [
            'أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي', 'ة' => 'ه', '²' => '2', '³' => '3', '٫' => '.',
            '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
        ]);
        // "م2" and "m3" are units, not sizes.
        $text = (string) preg_replace('/(?<!\p{L})[مm] ?[23](?![\d])/u', ' ', $text);
        preg_match_all('/\d+(?:\.\d+)?|\p{L}+/u', $text, $found);
        $words = [];
        $numbers = [];
        foreach ($found[0] as $token) {
            if (is_numeric($token)) {
                $numbers[] = (string) (float) $token;

                continue;
            }
            $word = (string) preg_replace('/^(?:وال|بال|كال|فال|لل|ال)(?=\p{Arabic}{3,})/u', '', $token);
            if (mb_strlen($word) > 1 && ! in_array($word, self::STOP, true)) {
                $words[] = $word;
            }
        }
        $words = array_values(array_unique($words));
        $numbers = array_values(array_unique($numbers));
        sort($words);
        sort($numbers);

        return [$words, $numbers];
    }
}
