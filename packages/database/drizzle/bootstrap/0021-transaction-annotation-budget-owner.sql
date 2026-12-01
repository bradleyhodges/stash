-- An existing annotation can survive an invalid or deleted budget link.
UPDATE stash.transaction_annotation AS a
SET budget_id = NULL
WHERE a.budget_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM stash.budget AS b
    WHERE b."user" = a."user" AND b.id = a.budget_id
  );

ALTER TABLE stash.transaction_annotation
    DROP CONSTRAINT transaction_annotation_budget_id_fkey,
    ADD CONSTRAINT transaction_annotation_budget_id_fkey
        FOREIGN KEY ("user", budget_id) REFERENCES stash.budget ("user", id)
        ON DELETE SET NULL (budget_id);
