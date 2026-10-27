<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            // Existing queue fixtures predate IR submission. New submitted IRs always
            // contain these exact immutable Controlled Evidence pins.
            $table->json('evidence_refs')->nullable()->after('site_contractor_drawing_id');
        });

        Schema::create('site_inspection_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('inspection_request_id')->constrained('site_inspection_requests')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_inspection_commands');
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->dropColumn('evidence_refs');
        });
    }
};
