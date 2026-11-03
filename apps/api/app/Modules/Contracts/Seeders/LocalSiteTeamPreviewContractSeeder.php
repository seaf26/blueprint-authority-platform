<?php

namespace App\Modules\Contracts\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class LocalSiteTeamPreviewContractSeeder extends Seeder
{
    public const CONTRACT_ID = 'c2000000-0000-4000-8000-000000000001';

    public const PROJECT_ID = 'fb2d6a10-59f9-4ed7-9e02-471d263e8877';

    public const OWNER_COMPANY_ID = '6df56d0f-d322-4fd6-88cb-2cad446ad643';

    public const CONTRACTOR_COMPANY_ID = '8e6bc48a-909d-4a04-b682-34b4e27979e5';

    public const OWNER_ACCOUNT_ID = 'd3ff46d0-ec08-4728-973a-b863b3424d25';

    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('The Site team preview Contract can only be seeded in the local environment.');
        }

        $project = DB::table('projects')->where('id', self::PROJECT_ID)->first();
        $contractor = DB::table('companies')->where('id', self::CONTRACTOR_COMPANY_ID)->first();
        if ($project === null || $project->owner_company_id !== self::OWNER_COMPANY_ID || $contractor === null) {
            throw new RuntimeException('Expected synthetic preview project and contractor company were not found.');
        }

        $existing = DB::table('contracts')->where('id', self::CONTRACT_ID)->first();
        if ($existing !== null) {
            $acceptedLoa = $existing->accepted_loa_ref === null
                ? null
                : json_decode((string) $existing->accepted_loa_ref, true, flags: JSON_THROW_ON_ERROR);
            $expectedLoa = [
                'recordType' => 'synthetic.local-preview-award',
                'recordId' => 'c2000000-0000-4000-8000-000000000003',
                'businessVersion' => 1,
                'synthetic' => true,
            ];
            $requiredHandover = $existing->required_handover_ref === null
                ? null
                : json_decode((string) $existing->required_handover_ref, true, flags: JSON_THROW_ON_ERROR);
            $expectedPreviewHandover = ['recordType' => 'site-handover', 'recordId' => 'c3000000-0000-4000-8000-000000000011', 'businessVersion' => 1];
            if (is_array($acceptedLoa)) {
                ksort($acceptedLoa);
            }
            ksort($expectedLoa);
            if (is_array($requiredHandover)) {
                ksort($requiredHandover);
            }
            ksort($expectedPreviewHandover);

            if ($existing->project_id !== self::PROJECT_ID || $existing->owner_company_id !== self::OWNER_COMPANY_ID
                || $existing->awarded_company_id !== self::CONTRACTOR_COMPANY_ID || $existing->state !== 'Active'
                || $existing->terms_file_version_id !== 'c2000000-0000-4000-8000-000000000004'
                || $acceptedLoa !== $expectedLoa || ! in_array($existing->site_activation, ['Locked', 'Available'], true)
                || ($requiredHandover !== null && $requiredHandover !== $expectedPreviewHandover)) {
                throw new RuntimeException('The deterministic local Site team preview Contract ID is already used by another record.');
            }

            if ($existing->site_activation !== 'Locked' || $requiredHandover !== null) {
                DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
                    'site_activation' => 'Locked',
                    'required_handover_ref' => null,
                    'updated_at' => now(),
                ]);
            }

            return;
        }

        $now = now();
        DB::table('contracts')->insert([
            'id' => self::CONTRACT_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => 'c2000000-0000-4000-8000-000000000002',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode([
                'recordType' => 'synthetic.local-preview-award',
                'recordId' => 'c2000000-0000-4000-8000-000000000003',
                'businessVersion' => 1,
                'synthetic' => true,
            ], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => 'c2000000-0000-4000-8000-000000000004',
            'state' => 'Active',
            'programme_status' => 'BaselineLocked',
            'site_activation' => 'Locked',
            'required_handover_ref' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
