<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 355: matching BOQ lines to a company's rate library belongs to no project.
        Schema::table('site_assistant_uses', function (Blueprint $table): void {
            $table->uuid('project_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        // Rows without a project cannot be made valid again, so the column stays nullable.
    }
};
