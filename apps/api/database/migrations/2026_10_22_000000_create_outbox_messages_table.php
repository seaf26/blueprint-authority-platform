<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('outbox_messages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique();
            $table->string('event_type');
            $table->unsignedSmallInteger('schema_version');
            $table->string('aggregate_type');
            $table->uuid('aggregate_id');
            $table->uuid('scope_company_id')->nullable()->index();
            $table->uuid('scope_project_id')->nullable()->index();
            $table->json('payload');
            $table->timestamp('occurred_at');
            $table->timestamp('published_at')->nullable()->index();
            $table->unsignedInteger('attempts')->default(0);
            $table->text('last_error')->nullable();
            $table->timestamps();

            $table->index(['aggregate_type', 'aggregate_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('outbox_messages');
    }
};
