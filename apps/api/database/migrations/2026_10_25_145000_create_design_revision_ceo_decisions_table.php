<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_revision_ceo_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('design_drawings')->restrictOnDelete();
            $table->foreignUuid('revision_id')->unique()->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('technical_signer_customer_account_id')->constrained('customer_accounts', 'id', 'drced_technical_signer_fk')->restrictOnDelete();
            $table->foreignUuid('decided_by_customer_account_id')->constrained('customer_accounts', 'id', 'drced_decider_fk')->restrictOnDelete();
            $table->string('decision', 16);
            $table->text('reason')->nullable();
            $table->unsignedInteger('source_business_version');
            $table->unsignedInteger('result_record_version');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('decided_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_revision_ceo_decisions');
    }
};
