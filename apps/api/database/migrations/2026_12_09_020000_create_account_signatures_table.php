<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Each person's own signature image for printed site forms (owner request 2026-12-09). The person draws it or uploads
 * a photo whose background is removed in the browser, reviews it and accepts it. Only a transparent PNG is kept, so it
 * sits cleanly on the signature line of a printed form. This is a picture on printouts, not the in-app signing record.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_signatures', function (Blueprint $table): void {
            $table->foreignUuid('customer_account_id')->primary()->constrained('customer_accounts')->restrictOnDelete();
            $table->longText('image_base64')->nullable();
            $table->unsignedSmallInteger('width')->nullable();
            $table->unsignedSmallInteger('height')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_signatures');
    }
};
