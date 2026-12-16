import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  extra,
}: {
  title: string;
  subtitle?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h2 className="ant-typography page-title" style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>
          {title}
        </h2>
        {subtitle && <div className="page-subtitle">{subtitle}</div>}
      </div>
      {extra && <div className="toolbar">{extra}</div>}
    </div>
  );
}

