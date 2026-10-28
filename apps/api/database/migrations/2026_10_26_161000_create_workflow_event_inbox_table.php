<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workflow_event_inbox', function (Blueprint $table): void {
            $table->uuid('event_id');
            $table->string('consumer_id', 128);
            $table->timestamp('processed_at');
            $table->timestamps();
            $table->primary(['consumer_id', 'event_id']);
            $table->index('processed_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workflow_event_inbox');
    }
};
