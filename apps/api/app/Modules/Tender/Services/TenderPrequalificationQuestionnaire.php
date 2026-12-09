<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Prequalification\QuestionnaireValues;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Pre-qualification questions on a published tender (spec 345).
 *
 * - The owner's procurement manager sets the questions until the first contractor submits pre-qualification;
 *   then they are locked so every contractor answers the same list.
 * - A registered contractor's contracts manager answers them. Answers can be changed until an attempt is under
 *   review or has passed; after a Fail they can be changed again for a resubmission.
 * - The owner's technical evaluator reads every contractor's answers next to the evidence.
 *
 * Unanswered required questions are shown, never enforced: the existing submit and evaluation steps are unchanged,
 * and the evaluator still decides Pass or Fail by hand (owner answer, 9 Dec).
 */
final readonly class TenderPrequalificationQuestionnaire
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forOwner(User $user, string $tenderId): array
    {
        $package = $this->ownerPackage($user, $tenderId);
        if (! is_object($package)) {
            return ['status' => $package];
        }

        return ['status' => 'ready', 'result' => $this->ownerView($package)];
    }

    /**
     * @param  mixed  $questions  the full new list
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function setQuestions(User $user, string $tenderId, mixed $questions, int $version): array
    {
        $clean = QuestionnaireValues::normalizeQuestions($questions);
        if ($clean === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($user, $tenderId, $clean, $version): array {
            $package = $this->ownerPackage($user, $tenderId, true);
            if (! is_object($package)) {
                return ['status' => $package];
            }
            if ($this->locked($tenderId)) {
                return ['status' => 'locked'];
            }
            $row = DB::table('tender_prequalification_questionnaires')->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            if ((int) ($row->record_version ?? 0) !== $version) {
                return ['status' => 'conflict'];
            }
            $actor = $this->authority->customerAccountFor($user);
            $values = [
                'questions' => json_encode($clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'record_version' => $version + 1,
                'updated_by_account_id' => $actor?->id,
                'updated_by_company_id' => $actor?->company_id,
                'updated_at' => now(),
            ];
            if ($row === null) {
                DB::table('tender_prequalification_questionnaires')->insert($values + [
                    'tender_package_id' => $tenderId, 'project_id' => $package->project_id, 'created_at' => now(),
                ]);
            } else {
                DB::table('tender_prequalification_questionnaires')->where('tender_package_id', $tenderId)->update($values);
            }

            return ['status' => 'saved', 'result' => $this->ownerView($package)];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forContractor(User $user, string $tenderId): array
    {
        $context = $this->contractorContext($user, $tenderId);
        if (! is_array($context)) {
            return ['status' => $context];
        }

        return ['status' => 'ready', 'result' => $this->contractorView($context)];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function saveAnswers(User $user, string $tenderId, mixed $answers, int $version): array
    {
        return DB::transaction(function () use ($user, $tenderId, $answers, $version): array {
            $context = $this->contractorContext($user, $tenderId, true);
            if (! is_array($context)) {
                return ['status' => $context];
            }
            if (! $this->answersEditable($context['registration_id'])) {
                return ['status' => 'locked'];
            }
            $questions = $this->questions($tenderId);
            $clean = QuestionnaireValues::normalizeAnswers($answers, $questions);
            if ($questions === [] || $clean === null) {
                return ['status' => 'invalid'];
            }
            $row = DB::table('tender_prequalification_answers')->where('registration_id', $context['registration_id'])->lockForUpdate()->first();
            if ((int) ($row->record_version ?? 0) !== $version) {
                return ['status' => 'conflict'];
            }
            $values = [
                'answers' => json_encode($clean === [] ? new \stdClass : $clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'record_version' => $version + 1,
                'updated_by_account_id' => $context['account_id'],
                'updated_at' => now(),
            ];
            if ($row === null) {
                DB::table('tender_prequalification_answers')->insert($values + [
                    'registration_id' => $context['registration_id'], 'tender_package_id' => $tenderId,
                    'company_id' => $context['company_id'], 'created_at' => now(),
                ]);
            } else {
                DB::table('tender_prequalification_answers')->where('registration_id', $context['registration_id'])->update($values);
            }

            return ['status' => 'saved', 'result' => $this->contractorView($context)];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forEvaluator(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = DB::table('tender_packages')->where('id', $tenderId)->where('owner_company_id', $actor->company_id)
            ->where('state', 'published')->first(['id', 'project_id']);
        if ($package === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->tenderRole($actor, 'tender.prequalification.evaluate', $package->project_id, $tenderId, ['owner-technical-evaluator'])) {
            return ['status' => 'denied'];
        }
        $questions = $this->questions($tenderId);
        $registrations = DB::table('tender_registrations as registration')
            ->join('companies as company', 'company.id', '=', 'registration.company_id')
            ->leftJoin('tender_prequalification_answers as answer', 'answer.registration_id', '=', 'registration.id')
            ->where('registration.tender_package_id', $tenderId)
            ->where('registration.state', 'registered')
            ->orderBy('company.label')
            ->get(['registration.id', 'company.label', 'answer.answers', 'answer.updated_at']);
        $latest = DB::table('tender_prequalification_attempts')->where('tender_package_id', $tenderId)
            ->groupBy('registration_id')->selectRaw('registration_id, max(submitted_at) as submitted_at')->pluck('submitted_at', 'registration_id');
        $contractors = [];
        foreach ($registrations as $registration) {
            $answers = $this->decode($registration->answers ?? null);
            $submitted = $latest[$registration->id] ?? null;
            $contractors[] = [
                'registrationId' => $registration->id,
                'company' => $registration->label,
                'answers' => (object) $answers,
                'missingRequired' => QuestionnaireValues::missingRequired($questions, $answers),
                'answeredAt' => $this->iso($registration->updated_at ?? null),
                'lastSubmittedAt' => $this->iso($submitted),
                'changedAfterSubmission' => $submitted !== null && $registration->updated_at !== null && $registration->updated_at > $submitted,
            ];
        }

        return ['status' => 'ready', 'result' => ['tenderId' => $tenderId, 'questions' => $questions, 'contractors' => $contractors]];
    }

    /** @return object|string the package, or why it cannot be used */
    private function ownerPackage(User $user, string $tenderId, bool $lock = false): object|string
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Owner', $actor->company->company_types, true)) {
            return 'denied';
        }
        $query = DB::table('tender_packages')->where('id', $tenderId)->where('owner_company_id', $actor->company_id)->where('state', 'published');
        $package = ($lock ? $query->lockForUpdate() : $query)->first(['id', 'project_id']);
        if ($package === null) {
            return 'inaccessible';
        }
        $role = $this->authority->roleForProjectAction($user, 'tender.publish', $package->project_id, AppointmentRequirement::None,
            ['owner-procurement-manager'], phase: 'Tender');

        return $role === 'owner-procurement-manager' ? $package : 'denied';
    }

    /** @return array<string,mixed> */
    private function ownerView(object $package): array
    {
        $row = DB::table('tender_prequalification_questionnaires')->where('tender_package_id', $package->id)->first();

        return [
            'tenderId' => $package->id,
            'questions' => $row === null ? [] : $this->decodeList($row->questions),
            'recordVersion' => (int) ($row->record_version ?? 0),
            'locked' => $this->locked($package->id),
            'starter' => QuestionnaireValues::starter(),
        ];
    }

    /** @return array<string,string>|string the registration context, or why it cannot be used */
    private function contractorContext(User $user, string $tenderId, bool $lock = false): array|string
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return 'denied';
        }
        $query = DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->where('package.id', $tenderId)->where('registration.company_id', $actor->company_id)
            ->where('registration.state', 'registered')->where('package.state', 'published')
            ->where('package.owner_company_id', '!=', $actor->company_id);
        $row = ($lock ? $query->lockForUpdate() : $query)->first(['registration.id', 'package.project_id']);
        if ($row === null) {
            return 'inaccessible';
        }
        if (! $this->tenderRole($actor, 'tender.prequalification.submit', $row->project_id, $tenderId, ['contractor-contracts-manager'])) {
            return 'denied';
        }

        return ['registration_id' => $row->id, 'tender_id' => $tenderId, 'account_id' => $actor->id, 'company_id' => $actor->company_id];
    }

    /**
     * @param  array<string,string>  $context
     * @return array<string,mixed>
     */
    private function contractorView(array $context): array
    {
        $questions = $this->questions($context['tender_id']);
        $row = DB::table('tender_prequalification_answers')->where('registration_id', $context['registration_id'])->first();
        $answers = $this->decode($row->answers ?? null);

        return [
            'tenderId' => $context['tender_id'],
            'questions' => $questions,
            'answers' => (object) $answers,
            'missingRequired' => QuestionnaireValues::missingRequired($questions, $answers),
            'recordVersion' => (int) ($row->record_version ?? 0),
            'answeredAt' => $this->iso($row->updated_at ?? null),
            'editable' => $questions !== [] && $this->answersEditable($context['registration_id']),
        ];
    }

    /** Answers stay open until an attempt is under review or has passed; a Fail opens them again. */
    private function answersEditable(string $registrationId): bool
    {
        $latest = DB::table('tender_prequalification_attempts as attempt')
            ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('attempt.registration_id', $registrationId)->orderByDesc('attempt.attempt_number')->first(['decision.decision']);

        return $latest === null || $latest->decision === 'Fail';
    }

    private function locked(string $tenderId): bool
    {
        return DB::table('tender_prequalification_attempts')->where('tender_package_id', $tenderId)->exists();
    }

    /** @return list<array<string,mixed>> */
    private function questions(string $tenderId): array
    {
        return $this->decodeList(DB::table('tender_prequalification_questionnaires')->where('tender_package_id', $tenderId)->value('questions'));
    }

    /** @param  list<string>  $roles */
    private function tenderRole(CustomerAccount $actor, string $permission, string $projectId, string $tenderId, array $roles): bool
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, $permission, ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None, now(), $roles,
            phase: 'Tender', recordState: 'published',
        )) !== [];
    }

    /** @return list<array<string,mixed>> */
    private function decodeList(mixed $json): array
    {
        $value = is_string($json) ? json_decode($json, true) : null;

        return is_array($value) && array_is_list($value) ? $value : [];
    }

    /** @return array<string,mixed> */
    private function decode(mixed $json): array
    {
        $value = is_string($json) ? json_decode($json, true) : null;

        return is_array($value) && ! array_is_list($value) ? $value : [];
    }

    private function iso(mixed $value): ?string
    {
        return is_string($value) && $value !== '' ? Carbon::parse($value, 'UTC')->toISOString() : null;
    }
}
