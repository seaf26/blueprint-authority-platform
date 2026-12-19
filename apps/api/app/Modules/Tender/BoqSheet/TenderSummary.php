<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Access\TenderAccess;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Owner request 19 Dec 2026: what a contractor may read about a published tender before registering interest. It names
 * the owner, the BOQ and its section titles, the owner's conditions and the prequalification questions. It never carries
 * BOQ lines, quantities, prices or files. Readable by the tender's owner company and by a contractor company that may
 * see the tender (public, or invited).
 */
final readonly class TenderSummary
{
    public function __construct(private CurrentCustomerAuthority $authority, private TenderBoqTitle $boqTitle) {}

    /** @return array{status:string,summary?:array<string,mixed>} */
    public function read(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['owner_company_id', 'state']);
        if ($actor === null || $package === null) {
            return ['status' => 'inaccessible'];
        }
        $contractorMaySee = $package->state === 'published'
            && in_array('Contractor', $actor->company->company_types, true)
            && TenderAccess::companyMaySee($tenderId, $actor->company_id);
        if ($package->owner_company_id !== $actor->company_id && ! $contractorMaySee) {
            return ['status' => 'inaccessible'];
        }

        $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)
            ->first(['bid_bond_required', 'bid_bond_requirement_text', 'clarification_deadline']);
        $conditions = DB::table('tender_package_penalty_texts')->where('tender_package_id', $tenderId)->value('proposed_text');
        $questions = json_decode((string) DB::table('tender_prequalification_questionnaires')
            ->where('tender_package_id', $tenderId)->value('questions'), true);
        $sections = json_decode((string) DB::table('tender_package_file_versions as pin')
            ->join('tender_boq_sheets as sheet', 'sheet.issued_file_version_id', '=', 'pin.file_version_id')
            ->where('pin.tender_package_id', $tenderId)->where('pin.kind', 'boq')->value('sheet.issued_sections'), true);
        $bondRequired = (bool) ($configuration->bid_bond_required ?? false);

        return ['status' => 'ok', 'summary' => [
            'tenderId' => $tenderId,
            'ownerCompany' => (string) DB::table('companies')->where('id', $package->owner_company_id)->value('label'),
            'boqTitle' => $this->boqTitle->titleFor($tenderId),
            'workParts' => array_values(array_filter(array_map(
                static fn ($section): string => trim((string) ($section['title'] ?? '')),
                is_array($sections) ? $sections : [],
            ), static fn (string $title): bool => $title !== '')),
            // Null when the owner set no question window; questions are then not accepted.
            'questionsCloseAt' => isset($configuration->clarification_deadline)
                ? Carbon::parse($configuration->clarification_deadline)->toIso8601String() : null,
            'conditions' => is_string($conditions) && trim($conditions) !== '' ? trim($conditions) : null,
            'bidBondRequired' => $bondRequired,
            'bidBondText' => $bondRequired ? $configuration->bid_bond_requirement_text : null,
            'questions' => array_values(array_map(
                static fn (array $question): array => ['en' => (string) ($question['en'] ?? ''), 'ar' => (string) ($question['ar'] ?? '')],
                array_filter(is_array($questions) ? $questions : [], 'is_array'),
            )),
        ]];
    }
}
