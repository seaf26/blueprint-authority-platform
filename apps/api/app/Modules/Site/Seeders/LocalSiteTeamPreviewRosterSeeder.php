<?php

namespace App\Modules\Site\Seeders;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Seeders\LocalSiteTeamPreviewContractSeeder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class LocalSiteTeamPreviewRosterSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('The Site team roster preview can only be seeded in the local environment.');
        }

        $contract = app(SiteContractSourceReader::class)->contractForSite(LocalSiteTeamPreviewContractSeeder::CONTRACT_ID);
        if ($contract === null || $contract->projectId !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
            || $contract->awardedCompanyId !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID) {
            throw new RuntimeException('The expected synthetic local preview Contract must be seeded before its Site roster.');
        }

        $existingCount = DB::table('site_contract_team_rosters')->where('contract_id', $contract->id)->count();
        if ($existingCount > 0) {
            if ($existingCount !== 3) {
                throw new RuntimeException('The local preview Contract already has a partial roster; no existing data was changed.');
            }

            return;
        }

        $now = now();
        $profiles = [
            [
                'member_id' => 'c2000000-0000-4000-8000-000000000011',
                'name' => 'Nadia Farouk (Synthetic)', 'role' => 'Project Manager',
                'qualification' => 'BSc Civil Engineering (synthetic)',
                'professional_body' => 'Synthetic Construction Professionals Register',
                'registration_no' => 'SYN-CPR-001', 'years_experience' => 18,
                'projects' => [['project' => 'Synthetic Community Centre', 'scope' => 'Building and external works', 'role' => 'Project Manager', 'completed_year' => 2024]],
            ],
            [
                'member_id' => 'c2000000-0000-4000-8000-000000000012',
                'name' => 'Omar Nabil (Synthetic)', 'role' => 'Site Manager',
                'qualification' => 'BEng Construction Engineering (synthetic)',
                'professional_body' => 'Synthetic Construction Professionals Register',
                'registration_no' => 'SYN-CPR-002', 'years_experience' => 14,
                'projects' => [['project' => 'Synthetic Community Centre', 'scope' => 'Structural and finishing works', 'role' => 'Site Manager', 'completed_year' => 2024]],
            ],
            [
                'member_id' => 'c2000000-0000-4000-8000-000000000013',
                'name' => 'Salma Adel (Synthetic)', 'role' => 'HSE Manager',
                'qualification' => 'MSc Occupational Health and Safety (synthetic)',
                'professional_body' => 'Synthetic Safety Professionals Register',
                'registration_no' => 'SYN-SPR-003', 'years_experience' => 11,
                'projects' => [['project' => 'Synthetic Utilities Upgrade', 'scope' => 'Construction health and safety', 'role' => 'HSE Manager', 'completed_year' => 2023]],
            ],
        ];

        foreach ($profiles as $profile) {
            DB::table('site_contract_team_rosters')->insert([
                'id' => (string) Str::uuid(),
                'contract_id' => $contract->id,
                'project_id' => $contract->projectId,
                'company_id' => $contract->awardedCompanyId,
                'member_id' => $profile['member_id'],
                'team_version' => 1,
                'name' => $profile['name'],
                'role' => $profile['role'],
                'qualification' => $profile['qualification'],
                'professional_body' => $profile['professional_body'],
                'registration_no' => $profile['registration_no'],
                'years_experience' => $profile['years_experience'],
                'project_experience' => json_encode($profile['projects'], JSON_THROW_ON_ERROR),
                'source_ref' => json_encode([
                    'recordType' => 'synthetic.local-preview-awarded-team',
                    'recordId' => 'c2000000-0000-4000-8000-000000000003',
                    'businessVersion' => 1,
                    'synthetic' => true,
                    'fieldStructureSources' => [
                        'https://www.contractsfinder.service.gov.uk/Notice/Attachment/c3171a60-0654-4052-955a-bb154c812db8',
                        'https://prod-ecepp-ap.publish.aem.ebrd.com/home/work-with-us/project-procurement/library-of-forms-and-alternative-options.html',
                        'https://documents.easytenders.co.za/public/tenders/2026/04/219432/cidb-bid-document-template-73873.pdf',
                    ],
                ], JSON_THROW_ON_ERROR),
                'created_at' => $now,
            ]);
        }
    }
}
