<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A company's letterhead: names, contact lines and logo, printed on site forms (daily report and the AMC-style forms).
 * Owner request 2026-12-08: the logo is not fixed on the forms; each Owner, Consultant and Contractor keeps its own in
 * its company profile. The logo is small (PNG/JPEG/WebP, 512 KB at most) and kept here as base64 so it needs no
 * project-scoped evidence file.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_profiles', function (Blueprint $table): void {
            $table->foreignUuid('company_id')->primary()->constrained('companies')->restrictOnDelete();
            $table->string('name_en', 160)->nullable();
            $table->string('name_ar', 160)->nullable();
            $table->string('address', 300)->nullable();
            $table->string('phone', 80)->nullable();
            $table->string('email', 160)->nullable();
            $table->string('website', 160)->nullable();
            $table->string('logo_media_type', 20)->nullable();
            $table->longText('logo_base64')->nullable();
            $table->unsignedInteger('record_version');
            $table->foreignUuid('updated_by_customer_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampsTz();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_profiles');
    }
};
