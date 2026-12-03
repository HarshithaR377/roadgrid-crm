import { ExportMenu } from '@/components/common/ExportMenu';
import React, { useEffect, useState } from 'react';
import { useCrmData } from '@/context/CrmDataContext';
import { getReportsBundle, type ReportsBundle } from '@/services/reportService';
import { HBarList } from '@/components/charts/HBarList';
import { DonutChart } from '@/components/charts/DonutChart';
import { LineSpark } from '@/components/charts/LineSpark';
import { EmptyState } from '@/components/common/EmptyState';

const EMPTY_BUNDLE: ReportsBundle = {
  byCategory: [],
  byLocation: [],
  byProduct: [],
  engineerPerformance: [],
  warrantyVsNonWarranty: [],
  slaCompliance: [],
  monthlyVolume: [],
  repeatComplaints: [],
};

export function ReportsPage() {
  const { tickets } = useCrmData();
  const [data, setData] = useState<ReportsBundle>(EMPTY_BUNDLE);

  useEffect(() => {
    getReportsBundle().then(setData);
  }, [tickets]);

  return (
    <div>
      <div className="toolbar">
        <span className="cell-sub">Download every report below as CSV or as an Excel workbook (one sheet per report).</span>
        <div style={{ marginLeft: 'auto' }}>
          <ExportMenu resource="reports" />
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="card card-pad">
          <div className="panel-title">Complaints by Category</div>
          <HBarList data={data.byCategory} />
        </div>
        <div className="card card-pad">
          <div className="panel-title">Complaints by Location</div>
          <HBarList data={data.byLocation} />
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card card-pad">
          <div className="panel-title">Complaints by Product</div>
          <HBarList data={data.byProduct} />
        </div>
        <div className="card card-pad">
          <div className="panel-title">Engineer Performance (tickets handled)</div>
          <HBarList data={data.engineerPerformance} />
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card card-pad">
          <div className="panel-title">Warranty vs Non-Warranty Complaints</div>
          <DonutChart data={data.warrantyVsNonWarranty} size={150} />
        </div>
        <div className="card card-pad">
          <div className="panel-title">SLA Compliance</div>
          <DonutChart data={data.slaCompliance} size={150} />
        </div>
      </div>

      <div className="section-head">
        <h2>Monthly Ticket Volume (last 14 days)</h2>
      </div>
      <div className="card card-pad">
        <LineSpark data={data.monthlyVolume} />
      </div>

      <div className="section-head">
        <h2>Repeat Complaints (same charger, multiple tickets)</h2>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Charger</th>
              <th>Number of Tickets</th>
            </tr>
          </thead>
          <tbody>
            {data.repeatComplaints.length === 0 && (
              <tr>
                <td colSpan={2}>
                  <EmptyState>No repeat complaints found.</EmptyState>
                </td>
              </tr>
            )}
            {data.repeatComplaints.map((r) => (
              <tr key={r.label}>
                <td className="cell-link">{r.label}</td>
                <td>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
