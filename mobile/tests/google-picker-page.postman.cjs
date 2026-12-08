pm.test('Picker page is deployed',()=>pm.response.to.have.status(200));
pm.test('Page has search, selection and its script',()=>{
 const html=pm.response.text();
 pm.expect(html).to.include('id="search"');pm.expect(html).to.include('id="confirm"');
 pm.expect(html).to.include('/static/google-place-picker.js');
});
pm.test('No API key is embedded in page HTML',()=>pm.expect(pm.response.text()).not.to.match(/AIza[\w-]{20,}/));
