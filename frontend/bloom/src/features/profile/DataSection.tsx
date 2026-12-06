import { Download, Database } from "lucide-react";
import { SectionHeader } from "./profileSections.tsx";

interface DataSectionProps {
    saving: boolean;
    error: string | null;
    exportProgress: string;
    handleExport: () => void;
    handleImport: () => void;
}

function DataSection({
    saving, error, exportProgress,
    handleExport, handleImport,
}: DataSectionProps) {
    return (
        <>
            <SectionHeader id="data" icon={Database}>
                <p className="profile-section-desc">Export or import your data.</p>
            </SectionHeader>

            <div className="profile-grid">
                <div className="profile-field">
                    <label htmlFor="exportData">Export</label>
                    <p className="profile-section-desc">Download your data as a JSON file.</p>
                    <button type="button" className="button-component white" onClick={handleExport}>
                        <Download size={14} />
                        Export data
                    </button>
                    {exportProgress && <span className="profile-saving">{exportProgress}</span>}
                </div>
            </div>

            <div className="profile-section">
                <div className="profile-section-head">
                    <h2 className="profile-section-title">Import</h2>
                    <p className="profile-section-desc">Import data from a JSON file.</p>
                </div>
                <div className="profile-grid">
                    <div className="profile-field">
                        <label htmlFor="importFile">JSON file</label>
                        <input type="file" id="importFile" accept=".json" onChange={handleImport} />
                    </div>
                </div>
                {saving && <span className="profile-saving">Importing...</span>}
                {error && <div className="error-banner">{error}</div>}
            </div>
        </>
    );
}

export default DataSection;
