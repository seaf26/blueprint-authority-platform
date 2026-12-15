<?php

namespace App\Modules\Site\Services\Assistant;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 357: the site agent (owner decision 15 Dec 2026). A person writes one request in their own words; the agent splits it
 * into steps, one per site form (inspection request, RFI, NCR, daily report), and drafts each step with that form's own
 * assistant and access check. Nothing is sent or saved here: each step is filled into its form, where the person confirms
 * and sends it. It never approves, signs, grades, certifies, awards or pays.
 */
final class SiteAgent
{
    public const MAX_REQUEST = 2000;

    public const MAX_STEPS = 4;

    /** The forms the agent can fill, in the order offered. */
    public const FORMS = ['inspection-request', 'rfi', 'ncr', 'daily-report'];

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private AssistantHelpers $helpers,
        private DraftDailyReportWithAssistant $dailyReport,
        private DraftSiteInspectionWithAssistant $inspection,
        private DraftSiteIssueWithAssistant $issue,
    ) {}

    /**
     * Where the person can use the agent: their contracts, each with the forms they may fill there.
     *
     * @return array{available:bool,remainingThisMonth:int,contracts:list<array{projectId:string,contractId:string,projectLabel:string,forms:list<string>}>}
     */
    public function places(User $user): array
    {
        $list = $this->helpers->forUser($user);
        $contracts = [];
        foreach ($list['helpers'] as $helper) {
            if (! in_array($helper['key'], self::FORMS, true)) {
                continue;
            }
            foreach ($helper['places'] as $place) {
                if ($place['contractId'] === null || $place['projectId'] === null) {
                    continue;
                }
                $contracts[$place['contractId']] ??= [
                    'projectId' => $place['projectId'],
                    'contractId' => $place['contractId'],
                    'projectLabel' => (string) ($place['projectLabel'] ?? ''),
                    'forms' => [],
                ];
                $contracts[$place['contractId']]['forms'][] = $helper['key'];
            }
        }
        foreach ($contracts as &$contract) {
            $contract['forms'] = array_values(array_intersect(self::FORMS, $contract['forms']));
        }
        unset($contract);

        return [
            'available' => $list['available'] && $contracts !== [],
            'remainingThisMonth' => $list['remainingThisMonth'],
            'contracts' => array_values($contracts),
        ];
    }

    /**
     * @return array{status:string,reply?:string,steps?:list<array<string,mixed>>,remainingThisMonth?:int}
     */
    public function plan(User $user, string $contractId, string $request, ?UploadedFile $photo, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        $forms = $this->formsOn($user, $contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($forms === [] || $actor === null) {
            return ['status' => 'inaccessible'];
        }
        $companyId = (string) $actor->company_id;
        if ($this->remainingThisMonth($companyId) <= 0) {
            return ['status' => 'limit-reached'];
        }

        $content = $photo === null ? $request : $request."\n\n(The person attached one photo.)";
        try {
            $result = $this->model->complete(self::systemPrompt($forms, $locale), [['role' => 'user', 'content' => $content]], self::schema($forms));
        } catch (SiteAssistantUnavailable) {
            $this->recordUse($actor, $contractId, 'failed', 0, 0, 0);

            return ['status' => 'model-failed'];
        }
        $this->recordUse($actor, $contractId, $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
        if ($result['outcome'] === 'refused' || $result['output'] === null) {
            return ['status' => 'declined', 'remainingThisMonth' => $this->remainingThisMonth($companyId)];
        }

        $output = $result['output'];
        $steps = [];
        foreach (is_array($output['steps'] ?? null) ? $output['steps'] : [] as $step) {
            $form = is_array($step) ? ($step['form'] ?? null) : null;
            $what = is_array($step) && is_string($step['request'] ?? null) ? trim($step['request']) : '';
            // Only forms this person may fill on this contract, each once, and never more than the limit.
            if (! in_array($form, $forms, true) || $what === '' || in_array($form, array_column($steps, 'form'), true) || count($steps) >= self::MAX_STEPS) {
                continue;
            }
            $steps[] = ['form' => $form, 'request' => Str::limit($what, 1500, '')];
        }

        $drafted = [];
        foreach ($steps as $step) {
            if ($this->remainingThisMonth($companyId) <= 0) {
                $drafted[] = ['form' => $step['form'], 'request' => $step['request'], 'status' => 'limit-reached'];

                continue;
            }
            // Each form's own assistant drafts its step, with its own access check, prompt and record of use.
            // The other parts of the request go to other forms, so this form's assistant is told to stay on its own form.
            $message = $step['request']."\n\n(Other parts of the person's request are prepared in other forms. Fill in only this form and do not mention other forms.)";
            $draft = match ($step['form']) {
                'inspection-request' => $this->inspection->draft($user, $contractId, $message, [], $photo, $locale),
                'daily-report' => $this->dailyReport->draft($user, $contractId, $message, [], [], $photo, $locale),
                default => $this->issue->draft($user, $step['form'], $contractId, $message, [], [], $photo, $locale),
            };
            $drafted[] = [
                'form' => $step['form'],
                'request' => $step['request'],
                'status' => $draft['status'] === 'ready' ? 'ready' : ($draft['status'] === 'limit-reached' ? 'limit-reached' : 'failed'),
                'reply' => (string) ($draft['reply'] ?? ''),
                'draft' => $draft['status'] === 'ready' ? ($draft['draft'] ?? []) : null,
                'observations' => array_values($draft['observations'] ?? []),
            ];
        }

        return [
            'status' => 'ready',
            'reply' => Str::limit(is_string($output['reply'] ?? null) ? trim($output['reply']) : '', 1000, ''),
            'steps' => $drafted,
            'remainingThisMonth' => $this->remainingThisMonth($companyId),
        ];
    }

    /** @return list<string> */
    private function formsOn(User $user, string $contractId): array
    {
        foreach ($this->places($user)['contracts'] as $contract) {
            if ($contract['contractId'] === $contractId) {
                return $contract['forms'];
            }
        }

        return [];
    }

    /** @param  list<string>  $forms */
    public static function systemPrompt(array $forms, string $locale): string
    {
        $about = [
            'inspection-request' => 'inspection-request: the contractor asks the consultant to inspect finished work (what, where, when).',
            'rfi' => 'rfi: a question from the contractor to the designer about a drawing or specification.',
            'ncr' => 'ncr: the resident engineer records work that does not meet the specification and asks for correction.',
            'daily-report' => "daily-report: the contractor's report of today's site work, labour, equipment and weather.",
        ];
        $list = implode("\n", array_map(fn (string $form) => '- '.$about[$form], $forms));
        $language = $locale === 'ar' ? 'Modern Standard Arabic' : 'English';

        return <<<PROMPT
You are the site agent of a construction project platform. A person on site writes one request. Split it into steps, one
per site form, using only these forms (the only ones this person may fill on this contract):
{$list}

Rules:
- Each step is one form, used at most once. For each step write "request": what to put in that form, in the person's words,
  with every detail they gave for it (places, grid lines, levels, dates, numbers). Do not invent details.
- Use only the forms listed. If the request needs something else (approving, signing, grading, certifying, awarding, paying,
  messages, tasks, money), do not make a step for it; say in the reply that you cannot do that yet.
- If nothing in the request fits a listed form, return no steps and say in the reply which forms you can fill.
- "reply": one or two short sentences to the person, in {$language}, saying what you will prepare. Nothing is sent until the
  person confirms each form.
PROMPT;
    }

    /**
     * @param  list<string>  $forms
     * @return array<string,mixed>
     */
    public static function schema(array $forms): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'reply' => ['type' => 'string'],
                'steps' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'form' => ['type' => 'string', 'enum' => array_values($forms)],
                            'request' => ['type' => 'string'],
                        ],
                        'required' => ['form', 'request'],
                        'additionalProperties' => false,
                    ],
                ],
            ],
            'required' => ['reply', 'steps'],
            'additionalProperties' => false,
        ];
    }

    private function remainingThisMonth(string $companyId): int
    {
        $limit = max(0, (int) config('services.site_assistant.monthly_drafts_per_company', 0));
        $used = DB::table('site_assistant_uses')
            ->where('company_id', $companyId)
            ->where('occurred_at', '>=', Carbon::now('UTC')->startOfMonth())
            ->count();

        return max(0, $limit - $used);
    }

    private function recordUse(object $actor, string $contractId, string $outcome, int $input, int $output, int $cacheRead): void
    {
        DB::table('site_assistant_uses')->insert([
            'id' => (string) Str::uuid(),
            'company_id' => (string) $actor->company_id,
            'customer_account_id' => (string) $actor->id,
            'project_id' => DB::table('contracts')->where('id', $contractId)->value('project_id'),
            'contract_id' => $contractId,
            'purpose' => 'agent-plan',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
