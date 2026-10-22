-- Defaults and the existing shared category catalogue, never customer records.
insert into stash.application_settings(id) values(true) on conflict do nothing;
insert into stash.instance_settings(singleton,currency) values(true,'AUD') on conflict do nothing;
insert into stash.notification_job(id) values(true) on conflict do nothing;

insert into stash.transaction_category (id, name, group_name, group_position, position, colour, icon) values
('groceries', 'Groceries', 'Food', '2', '0', '#EA580C', NULL),
('eating-out', 'Eating Out', 'Food', '2', '1', '#EA580C', NULL),
('getting-around', 'Getting Around', 'Transport', '3', '0', '#7C3AED', NULL),
('car', 'Car', 'Transport', '3', '1', '#7C3AED', NULL),
('rent-and-mortgage', 'Rent & Mortgage', 'Housing', '1', '0', '#C026D3', NULL),
('utilities', 'Utilities', 'Housing', '1', '1', '#C026D3', NULL),
('internet-and-phone', 'Internet & Phone', 'Housing', '1', '2', '#C026D3', NULL),
('home-and-garden', 'Home & Garden', 'Housing', '1', '3', '#C026D3', NULL),
('transfers', 'Transfers', 'Transfers', '8', '0', '#0D9488', NULL),
('everything-else', 'Everything Else', 'Other', '9', '0', '#475569', NULL),
('donations', 'Donations', 'Giving & Government', '7', '0', '#0284C7', NULL),
('government-and-tax', 'Government & Tax', 'Giving & Government', '7', '1', '#0284C7', NULL),
('entertainment', 'Entertainment', 'Lifestyle', '4', '0', '#9333EA', NULL),
('shopping', 'Shopping', 'Lifestyle', '4', '1', '#9333EA', NULL),
('personal-care', 'Personal Care', 'Lifestyle', '4', '2', '#9333EA', NULL),
('travel', 'Travel', 'Lifestyle', '4', '3', '#9333EA', NULL),
('insurance', 'Insurance', 'Commitments', '6', '0', '#4F46E5', NULL),
('education-and-childcare', 'Education & Childcare', 'Commitments', '6', '1', '#4F46E5', NULL),
('debt-payments', 'Debt Payments', 'Commitments', '6', '2', '#4F46E5', NULL),
('bank-fees', 'Bank Fees', 'Commitments', '6', '3', '#4F46E5', NULL),
('salary', 'Salary', 'Income', '0', '0', '#16A34A', NULL),
('other-income', 'Other Income', 'Income', '0', '1', '#16A34A', NULL),
('medical', 'Medical', 'Health', '5', '0', '#DC2626', NULL),
('pets', 'Pets', 'Health', '5', '1', '#DC2626', NULL)
on conflict do nothing;
