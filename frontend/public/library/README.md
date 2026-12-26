# The library

The text behind the links in the CV, one document for each link, so that an answer can come from the work itself and not only
from its title. These four are short notes made from public records, for the example CV.

- `docs/<id>.md`: one document. First `id`, `title`, `kind`, `cv_row`, `digest` and `terms`, then the text. Ids are three digits
  and never reused.
- `index.json`: the list, made from those first lines by the build.

A model sees the CV and one line for each document. It may ask to open up to three of them before it answers.
