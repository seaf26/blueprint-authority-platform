<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_ab_decision_validate_insert');
        DB::unprepared("CREATE TRIGGER site_grade_ab_decision_validate_insert BEFORE INSERT ON site_inspection_grade_ab_decisions FOR EACH ROW BEGIN IF NEW.business_version < 1 OR NEW.grade NOT IN ('A','B') OR (NEW.grade = 'A' AND (NEW.reason IS NOT NULL OR NEW.condition_description IS NOT NULL OR NEW.condition_status IS NOT NULL OR NEW.condition_responsible_company_id IS NOT NULL OR NEW.outcome_state <> 'accepted')) OR (NEW.grade = 'B' AND (NEW.reason IS NULL OR CHAR_LENGTH(TRIM(NEW.reason)) = 0 OR NEW.condition_description IS NULL OR CHAR_LENGTH(TRIM(NEW.condition_description)) = 0 OR NOT (NEW.reason <=> NEW.condition_description) OR NOT (NEW.condition_status <=> 'open') OR NEW.condition_responsible_company_id IS NULL OR NEW.outcome_state <> 'accepted-with-conditions')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade A/B decision facts are inconsistent'; END IF; END");

        DB::unprepared('DROP TRIGGER IF EXISTS site_accepted_quantity_validate_insert');
        DB::unprepared("CREATE TRIGGER site_accepted_quantity_validate_insert BEFORE INSERT ON site_accepted_quantities FOR EACH ROW BEGIN IF NEW.business_version < 1 OR NEW.contracted_quantity <= 0 OR NEW.verified_quantity <= 0 OR NEW.verified_quantity > NEW.contracted_quantity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Accepted Site quantity must be positive and at most its signed Contract quantity'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_ab_decision_validate_insert');
        DB::unprepared("CREATE TRIGGER site_grade_ab_decision_validate_insert BEFORE INSERT ON site_inspection_grade_ab_decisions FOR EACH ROW BEGIN IF NEW.grade NOT IN ('A','B') OR (NEW.grade = 'A' AND (NEW.condition_description IS NOT NULL OR NEW.condition_status IS NOT NULL OR NEW.condition_responsible_company_id IS NOT NULL OR NEW.outcome_state <> 'accepted')) OR (NEW.grade = 'B' AND (NEW.condition_description IS NULL OR NOT (NEW.condition_status <=> 'open') OR NEW.condition_responsible_company_id IS NULL OR NEW.outcome_state <> 'accepted-with-conditions')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade A/B decision facts are inconsistent'; END IF; END");

        DB::unprepared('DROP TRIGGER IF EXISTS site_accepted_quantity_validate_insert');
        DB::unprepared("CREATE TRIGGER site_accepted_quantity_validate_insert BEFORE INSERT ON site_accepted_quantities FOR EACH ROW BEGIN IF NEW.contracted_quantity <= 0 OR NEW.verified_quantity <= 0 OR NEW.verified_quantity > NEW.contracted_quantity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Accepted Site quantity must be positive and at most its signed Contract quantity'; END IF; END");
    }
};
