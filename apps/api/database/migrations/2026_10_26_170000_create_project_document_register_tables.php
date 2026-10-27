<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_documents', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('document_kind', 32);
            $table->string('title', 255);
            $table->unsignedInteger('current_version')->default(0);
            $table->timestamps();
            $table->unique(['id', 'project_id']);
            $table->index(['project_id', 'document_kind', 'id']);
        });

        Schema::create('project_document_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_document_id')->constrained('project_documents')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->uuid('file_version_id')->unique();
            $table->foreignUuid('uploaded_by_customer_account_id');
            $table->timestamp('recorded_at');
            $table->timestamps();
            $table->unique(['project_document_id', 'business_version'], 'project_document_version_unique');
            $table->foreign('uploaded_by_customer_account_id', 'project_document_uploader_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('file_version_id', 'project_document_file_version_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
        });
        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER project_documents_identity_immutable BEFORE UPDATE ON project_documents WHEN NEW.id != OLD.id OR NEW.project_id != OLD.project_id OR NEW.owner_company_id != OLD.owner_company_id OR NEW.document_kind != OLD.document_kind OR NEW.title != OLD.title OR NEW.current_version != OLD.current_version + 1 BEGIN SELECT RAISE(ABORT, 'Project document identity is immutable and versions must append'); END");
            DB::unprepared("CREATE TRIGGER project_document_versions_immutable_update BEFORE UPDATE ON project_document_versions BEGIN SELECT RAISE(ABORT, 'Project document versions are immutable'); END");
            DB::unprepared("CREATE TRIGGER project_document_versions_immutable_delete BEFORE DELETE ON project_document_versions BEGIN SELECT RAISE(ABORT, 'Project document versions are immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER project_documents_identity_immutable BEFORE UPDATE ON project_documents FOR EACH ROW BEGIN IF NEW.id <> OLD.id OR NEW.project_id <> OLD.project_id OR NEW.owner_company_id <> OLD.owner_company_id OR NEW.document_kind <> OLD.document_kind OR NEW.title <> OLD.title OR NEW.current_version <> OLD.current_version + 1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project document identity is immutable and versions must append'; END IF; END");
            DB::unprepared("CREATE TRIGGER project_document_versions_immutable_update BEFORE UPDATE ON project_document_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project document versions are immutable'");
            DB::unprepared("CREATE TRIGGER project_document_versions_immutable_delete BEFORE DELETE ON project_document_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project document versions are immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS project_documents_identity_immutable');
        DB::unprepared('DROP TRIGGER IF EXISTS project_document_versions_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_document_versions_immutable_delete');
        Schema::dropIfExists('project_document_versions');
        Schema::dropIfExists('project_documents');
    }
};
