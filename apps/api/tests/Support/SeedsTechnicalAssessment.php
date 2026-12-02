<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Records a technical assessment for a sealed bid, which a bid needs before it can be awarded. */
trait SeedsTechnicalAssessment
{
    /** Issues a newer evaluation setup version (setups are immutable) carrying the given minimum technical score. */
    private function seedEvaluationPassMark(string $tenderId, string $accountId, ?float $passMark): void
    {
        $version = (int) DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->max('business_version') + 1;
        $id = (string) Str::uuid();
        DB::table('tender_evaluation_configurations')->insert([
            'id' => $id, 'tender_package_id' => $tenderId, 'business_version' => $version, 'package_business_version' => 1, 'amendment_allowed' => false,
            'command_id' => 'fixture-config-'.$id, 'command_fingerprint' => str_repeat('c', 64), 'technical_pass_mark_percentage' => $passMark,
            'configured_by_customer_account_id' => $accountId, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now(),
        ]);
    }

    private function seedTechnicalAssessment(string $tenderId, string $bidId, string $assessorAccountId, float $scorePercentage = 80.0): void
    {
        $configurationId = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('id');
        if ($configurationId === null) {
            $configurationId = (string) Str::uuid();
            DB::table('tender_evaluation_configurations')->insert([
                'id' => $configurationId, 'tender_package_id' => $tenderId, 'business_version' => 1, 'package_business_version' => 1, 'amendment_allowed' => false,
                'command_id' => 'fixture-config-'.$configurationId, 'command_fingerprint' => str_repeat('c', 64),
                'configured_by_customer_account_id' => $assessorAccountId, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now(),
            ]);
        }
        $assessmentId = (string) Str::uuid();
        DB::table('tender_technical_assessments')->insert([
            'id' => $assessmentId, 'tender_package_id' => $tenderId, 'sealed_bid_id' => $bidId, 'configuration_id' => $configurationId,
            'assessor_customer_account_id' => $assessorAccountId, 'package_business_version' => 1, 'bid_business_version' => 1, 'configuration_business_version' => 1,
            'assessment_version' => 1, 'weighted_score_percentage' => $scorePercentage, 'command_id' => 'fixture-assessment-'.$assessmentId,
            'command_fingerprint' => str_repeat('d', 64), 'created_at' => now(),
        ]);
    }
}
