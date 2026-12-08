import test from 'node:test';
import assert from 'node:assert/strict';
import articles from '../marketing/blog-articles.json' with {type:'json'};
import { defaults, tariffs, formatMetric } from '../assets/resources/doula-tarifs-model.js';
import { renderDoulaTarifs } from '../server/doula-tarifs.mjs';

test('reference figures agree with the article and the server rendering used by the PDF', () => {
  const values=tariffs(defaults);
  const decimal={annual:'27493.26',hourly:'28.46',minimum:'70.78',projected:'30386.34'};
  for(const [key,value] of Object.entries(decimal))assert.equal(values[key].toFixed(2),value);
  assert.deepEqual([values.hours,values.minutes,values.commercial],[966,135,75]);
  const article=JSON.stringify(articles.find(x=>x.slug==='comment-fixer-ses-tarifs-doula').sections);
  for(const value of ['27 493','28,46','966','2 h 15','70,78','75 €'])assert(article.includes(value));
  for(const key of Object.keys(decimal))assert(renderDoulaTarifs().includes(formatMetric(values[key],'money')));
});

test('accepts French decimals, evaluates actual turnover and applies a bounded surcharge', () => {
  assert.equal(tariffs({...defaults,direct:'5,00'}).minimum,tariffs(defaults).minimum);
  assert.equal(tariffs({...defaults,buffer:30}).commercial,95);
  assert.equal(tariffs({...defaults,income:400,weekly:10,weeks:48,share:100,social:0,training:0,fixed:0,direct:0,family:60,travel:0,prep:0}).commercial,10);
  assert(tariffs({...defaults,direct:90}).projected>41250);
});

test('rejects invalid values and zero denominators', () => {
  for(const changes of [{weekly:0},{weeks:0},{share:0},{family:0,travel:0,prep:0},{income:-1},{direct:Infinity},{social:99,training:1},{buffer:31}])
    assert(tariffs({...defaults,...changes}).errors);
  assert(tariffs({...defaults,income:''}).errors);
});
