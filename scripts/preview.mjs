import express from 'express'
const app = express()
app.use(express.static('dist/preview'))
app.listen(4173, '127.0.0.1', () => console.log('Local rehearsal: http://127.0.0.1:4173'))
