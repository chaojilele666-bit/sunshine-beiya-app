Component({
  properties:{label:String,retry:Boolean},
  methods:{reload(){this.triggerEvent('retry');}}
});
