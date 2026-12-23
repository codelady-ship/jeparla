-- #544: buyers search for pearl and bijouterie pieces in three languages, and V11 has only the jewelry
-- kinds and the metals. One word per side (V11 CHECK); Russian adjectives do not start like the noun, so
-- each form is its own row. "bijuteriya" itself finds the FASHION products by their kind (SearchSql).
-- A pair the admin already added, in either direction, is left as it is.
INSERT INTO search_synonyms (term, synonym)
SELECT p.term, p.synonym
FROM (VALUES ('pearl', 'mirvari'),
             ('pearls', 'mirvari'),
             ('inci', 'mirvari'),
             ('жемчуг', 'mirvari'),
             ('жемчуга', 'mirvari'),
             ('жемчугом', 'mirvari'),
             ('жемчужный', 'mirvari'),
             ('жемчужная', 'mirvari'),
             ('жемчужное', 'mirvari'),
             ('жемчужные', 'mirvari'),
             ('bijouterie', 'bijuteriya'),
             ('бижутерия', 'bijuteriya'),
             ('бижутерии', 'bijuteriya'),
             ('бижутерию', 'bijuteriya')) AS p (term, synonym)
WHERE NOT EXISTS (SELECT 1
                  FROM search_synonyms s
                  WHERE (s.term_folded = jeparla_fold(p.term) AND s.synonym_folded = jeparla_fold(p.synonym))
                     OR (s.term_folded = jeparla_fold(p.synonym) AND s.synonym_folded = jeparla_fold(p.term)));
