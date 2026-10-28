<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_contractor_drawing_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('drawing_id')->constrained('site_contractor_drawings')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'site_drawing_command_actor_fk')
                ->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('command_type', 64);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_contractor_drawing_commands');
    }
};
