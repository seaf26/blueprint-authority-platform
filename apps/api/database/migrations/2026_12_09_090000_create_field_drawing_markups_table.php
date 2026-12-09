<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 348: markups drawn on a contract's field drawing (the approved PDF shop drawing). A markup is a layer of shapes on
 * one exact file version and page, never a change to the file. Drafts are seen by the drawer's company only; a shared
 * markup is frozen and seen by every contract party (owner decision 9 Dec 2026).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('field_drawing_markups', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->uuid('shop_drawing_id');
            $table->uuid('file_version_id');
            $table->unsignedSmallInteger('page');
            $table->uuid('company_id');
            $table->uuid('author_customer_account_id');
            $table->string('state', 16);
            $table->json('shapes');
            $table->uuid('replaces_markup_id')->nullable();
            $table->unsignedInteger('record_version');
            $table->string('content_hash', 64);
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->timestampTz('shared_at')->nullable();
            $table->index(['contract_id', 'shop_drawing_id', 'file_version_id'], 'fdm_drawing_lookup');
            $table->unique('replaces_markup_id', 'fdm_replaces_once');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('field_drawing_markups');
    }
};
