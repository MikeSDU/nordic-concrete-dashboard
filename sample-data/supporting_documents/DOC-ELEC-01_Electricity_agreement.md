# DOC-ELEC-01 — Electricity agreement and billing basis
Fictional agreement extract, effective 1 January–31 March 2025.

- Site: Nordic Concrete ApS, Jutland. Price area DK1; meter NC-MAIN-01.
- Energy: interval metered kWh multiplied by the corresponding DK1 DKK/kWh value in the saved external price extract. Negative prices are retained.
- Service charge: DKK 0.315 per metered kWh. This is one fictional composite contractual charge for the case; it is not a representation of actual Danish grid tariffs or statutory charges.
- Subscription: DKK 450 per calendar month.
- No other electricity components are included in this simplified contract. The exercise does not model Danish electricity-tax or VAT rules.

The fictional supplier uses the saved API prices as its contractual reference for this exercise. Real supplier invoices may use a different reference and cannot automatically be reconciled to this API.

Energy is calculated at full supplied interval price precision and rounded once to two decimals per monthly charge. The service charge is rounded monthly; subscription is fixed. No rounding of each interval's cost is applied. Each component is booked separately to accounts 6000, 6010 and 6020 on the last day of the consumption month. The CSV bill extract supports these postings; do not add the extract to the ledger as additional costs.

Meter readings are interval quantities, not cumulative readings or kW. Non-working hours still have consumption. Account 6000 includes all intervals in the local calendar month, including weekends and nights. Evidence: data/electricity_bill_components.csv.
