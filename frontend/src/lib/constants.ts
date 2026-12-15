// SA financial years run April-March, formatted "YYYY/YY" (e.g. "2019/20").
// EARLIEST_FINANCIAL_YEAR must match app/main.py's EARLIEST_FINANCIAL_YEAR
// constant -- it's the year the lag-feature has no prior year to draw on.
// This range is a placeholder covering the years SAPS has historically
// published; it should be revisited once real uploaded data confirms actual
// coverage (dashboard views should ultimately derive "years with data" from
// crime_records rather than assuming this static list).
export const EARLIEST_FINANCIAL_YEAR = '2008/09';

function generateFinancialYears(startYear: number, endYear: number): string[] {
  const years: string[] = [];
  for (let y = startYear; y <= endYear; y++) {
    years.push(`${y}/${String((y + 1) % 100).padStart(2, '0')}`);
  }
  return years;
}

export const FINANCIAL_YEARS = generateFinancialYears(2008, 2023);

export const RISK_LEVEL_COLORS: Record<'Low' | 'Medium' | 'High', string> = {
  Low: '#3B7A5C',
  Medium: '#B7791F',
  High: '#A63A3F',
};
