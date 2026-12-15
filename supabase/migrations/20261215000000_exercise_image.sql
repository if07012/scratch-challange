-- Optional supporting image shown on the exercise detail page, with its own caption.
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE exercises ADD COLUMN IF NOT EXISTS image_description TEXT;
