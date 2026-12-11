-- Starter data so the app has something to show. EVERYTHING HERE IS UNVERIFIED.
-- Coordinates are approximate (from memory, ~100 m). Hours and prices are deliberately left empty:
-- Shubham verifies each place on Google Maps / by phone (data plan, due Jan 10) and flips verified = true.
-- Food places get a 'veg' / 'jain' tag only once someone confirms the menu.

insert into hostels (name, curfew, gate) values
  ('VIT Pune hostel (PLACEHOLDER — confirm name, curfew and gate)', '21:30', 'POINT(73.8682 18.4636)');

insert into places (name, loc, tags) values
  ('FC Road',                          'POINT(73.8410 18.5236)', '{food,shopping}'),
  ('Vaishali, FC Road',                'POINT(73.8410 18.5207)', '{food}'),
  ('Goodluck Cafe, FC Road',           'POINT(73.8410 18.5175)', '{food}'),
  ('JM Road',                          'POINT(73.8478 18.5196)', '{food,shopping}'),
  ('Shaniwar Wada',                    'POINT(73.8553 18.5195)', '{sightseeing}'),
  ('Dagdusheth Halwai Ganpati Temple', 'POINT(73.8561 18.5164)', '{sightseeing}'),
  ('Laxmi Road',                       'POINT(73.8540 18.5158)', '{shopping}'),
  ('Tulsi Baug',                       'POINT(73.8545 18.5147)', '{shopping}'),
  ('Raja Dinkar Kelkar Museum',        'POINT(73.8550 18.5108)', '{sightseeing}'),
  ('Saras Baug',                       'POINT(73.8524 18.5003)', '{chill}'),
  ('Parvati Hill',                     'POINT(73.8460 18.4970)', '{sightseeing,chill}'),
  ('Pu La Deshpande Garden',           'POINT(73.8375 18.4920)', '{chill}'),
  ('Taljai Hill',                      'POINT(73.8470 18.4840)', '{chill}'),
  ('Rajiv Gandhi Zoological Park, Katraj', 'POINT(73.8640 18.4520)', '{sightseeing}'),
  ('Camp / MG Road',                   'POINT(73.8792 18.5158)', '{shopping,food}'),
  ('Kayani Bakery, Camp',              'POINT(73.8810 18.5180)', '{food}'),
  ('Koregaon Park',                    'POINT(73.8930 18.5362)', '{food,chill}'),
  ('Bund Garden',                      'POINT(73.8800 18.5385)', '{chill}'),
  ('Aga Khan Palace',                  'POINT(73.9014 18.5524)', '{sightseeing}'),
  ('Phoenix Marketcity, Viman Nagar',  'POINT(73.9167 18.5622)', '{shopping,food}'),
  ('Amanora Mall, Hadapsar',           'POINT(73.9343 18.5186)', '{shopping,food}'),
  ('Seasons Mall, Hadapsar',           'POINT(73.9330 18.5190)', '{shopping}'),
  ('Vetal Tekdi',                      'POINT(73.8200 18.5240)', '{chill}'),
  ('Pashan Lake',                      'POINT(73.7850 18.5340)', '{chill}'),
  ('Sinhagad Fort (far: needs a full day)', 'POINT(73.7550 18.3660)', '{sightseeing}');
